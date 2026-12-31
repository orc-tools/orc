"""Keep the address even when a site won't give us a preview. No embeds, cookies or scripts."""
from html.parser import HTMLParser
import http.client
import ipaddress
import json
import re
import socket
import ssl
from urllib.parse import parse_qsl, unquote, urlencode, urljoin, urlsplit

import staged_images


def address(text):
    if not re.match(r'https?://', text, re.I) or re.search(r'[\s\\\x00-\x1f]', text):
        return None
    try:
        parts = urlsplit(text)
        if parts.hostname and parts.username is None and parts.port != 0:
            return parts
    except ValueError:
        pass
    return None


def post(parts):
    if parts.hostname in ('x.com', 'www.x.com', 'twitter.com', 'www.twitter.com', 'mobile.twitter.com', 'mobile.x.com'):
        return re.fullmatch(r'/([A-Za-z0-9_]+|i/web)/status/([0-9]+)(?:/.*)?', parts.path)


def youtube_id(parts):
    if not parts or parts.port not in (None, 443):
        return None
    path = parts.path.removesuffix('/')
    if parts.hostname in ('youtu.be', 'www.youtu.be'):
        video = path.removeprefix('/')
    elif parts.hostname in ('youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com'):
        if path == '/watch':
            video = next((v for k, v in parse_qsl(parts.query) if k == 'v'), '')
        elif path.startswith(('/shorts/', '/live/', '/embed/')):
            video = path.split('/', 2)[2]
        else:
            return None
    elif parts.hostname in ('youtube-nocookie.com', 'www.youtube-nocookie.com') and path.startswith('/embed/'):
        video = path.removeprefix('/embed/')
    else:
        return None
    return video if re.fullmatch('[A-Za-z0-9_-]{11}', video) else None


def key(url):
    # The share buttons add different tracking parameters to the same post.
    status = post(address(url))
    return 'x:' + status[2] if status else url


def title(parts):
    status = post(parts)
    if status:
        return 'Post on X' if status[1] in ('i', 'i/web') else '@%s on X' % status[1]
    if youtube_id(parts):
        return 'YouTube video'
    name = unquote(parts.path.rstrip('/').split('/')[-1]).replace('-', ' ').replace('_', ' ').strip()
    return (name or parts.hostname.removeprefix('www.'))[:160]


class Reader(HTMLParser):
    """Read page metadata or just the first paragraph of an X oEmbed response."""

    def __init__(self):
        super().__init__()
        self.fields = {}
        self.reading = None

    def handle_starttag(self, tag, attrs):
        fields = dict(attrs)
        if tag == 'meta' and fields.get('content'):
            key = (fields.get('property') or fields.get('name') or '').lower()
            self.fields.setdefault(key, fields['content'])
        if tag in ('title', 'p') and tag not in self.fields:
            self.reading = tag
            self.fields[tag] = ''
        if tag == 'br':
            self.handle_data(' ')

    def handle_endtag(self, tag):
        if self.reading == tag:
            self.reading = None

    def handle_data(self, data):
        if self.reading:
            self.fields[self.reading] += data

    def get(self, *names):
        return next((' '.join(self.fields[key].split()) for key in names if self.fields.get(key)), '')


def fetch(url, limit):
    """Read only a public HTTPS origin. Pin the checked address through TLS, even on redirects."""
    for _ in range(3):
        parts = address(url)
        if not parts or parts.scheme != 'https' or parts.port not in (None, 443) or '.' not in parts.hostname:
            raise ValueError('Not a public web page')
        host = parts.hostname.encode('idna').decode('ascii')
        addresses = socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)
        for info in addresses:
            ip = ipaddress.ip_address(info[4][0])
            if not ip.is_global or ip.is_multicast or ip.is_reserved:
                raise ValueError('Private address')
        path = (parts.path or '/') + ('?' + parts.query if parts.query else '')
        with socket.create_connection((addresses[0][4][0], 443), timeout=4) as raw:
            client = http.client.HTTPSConnection(host, timeout=4)
            client.sock = ssl.create_default_context().wrap_socket(raw, server_hostname=host)
            try:
                client.request('GET', path, headers={'User-Agent': 'Orc/1.0 (link preview)'})
                with client.getresponse() as response:
                    if response.status in (301, 302, 303, 307, 308) and response.getheader('Location'):
                        url = urljoin(url, response.getheader('Location'))
                        continue
                    if response.status == 200:
                        return url, response.read(limit)
                    break
            finally:
                client.close()
    raise ValueError('No preview')


def cover(url):
    if not url:
        return None
    _, data = fetch(url, 2 * 1024 * 1024 + 1)
    if len(data) <= 2 * 1024 * 1024 and staged_images.image_type(data) in ('image/png', 'image/jpeg', 'image/webp', 'image/gif'):
        return data


def twitter_picture(value, size=''):
    """X's own picture host, so a reply can never send this computer anywhere else."""
    parts = address(value) if isinstance(value, str) else None
    if not parts or parts.hostname != 'pbs.twimg.com':
        return ''
    if size.startswith('/'):
        return f'https://{parts.hostname}{parts.path}{size}'
    query = size and urlencode({**dict(parse_qsl(parts.query)), 'name': size}) or parts.query
    return f'https://{parts.hostname}{parts.path}' + ('?' + query if query else '')


def line(value, limit):
    return ' '.join(value.split())[:limit] if isinstance(value, str) else ''


def fields(value):
    return value if isinstance(value, dict) else {}


def rows(value):
    return [row for row in value if isinstance(row, dict)] if isinstance(value, list) else []


def look_up_post(status):
    """X's own preview is words only. FxEmbed reads the same public post with its pictures."""
    _, raw = fetch('https://api.fxtwitter.com/2/status/' + status, 1024 * 1024)
    found = fields(fields(json.loads(raw)).get('status'))
    author = fields(found.get('author'))
    if not author:
        raise ValueError('No post')
    post = {}
    pictures = {'avatar': twitter_picture(author.get('avatar_url')),
                'banner': twitter_picture(author.get('banner_url'), '/600x200')}
    # Its own pictures come first, then those of a post it quotes, then a linked page.
    for source in (found, fields(found.get('quote'))):
        shown = fields(source.get('media'))
        photos, videos = rows(shown.get('photos')), rows(shown.get('videos'))
        if photos or videos:
            stills = [twitter_picture(row.get('url'), 'medium') for row in photos]
            stills += [twitter_picture(row.get('thumbnail_url')) for row in videos]
            stills = [url for url in stills if url]
            pictures.update(zip(('cover', 'second'), stills))
            if len(stills) > 1:
                post['photos'] = len(stills)
            seconds = videos[0].get('duration') if videos and not photos else None
            if type(seconds) in (int, float) and 0 < seconds < 2**31:
                post['seconds'] = max(1, round(seconds))
            break
    else:
        card = fields(found.get('card'))
        pictures['cover'] = twitter_picture(fields(card.get('image')).get('url'))
        if pictures['cover'] and line(card.get('domain'), 253):
            post['site'] = line(card['domain'], 253)
    name = line(author.get('name'), 150)
    if name:
        post['name'] = name
    stored = {}
    for kind, url in pictures.items():
        try:
            stored[kind] = cover(url)
        except ValueError:
            pass  # Gone from X. A dropped connection still fails the whole look, to try again later.
    text = found.get('text')
    return {'title': name and name + ' on X', 'excerpt': text.strip()[:3000] if isinstance(text, str) else '',
            'post': post, **{kind: data for kind, data in stored.items() if data}}


def preview(url):
    """A best-effort title, words and pictures for a link already saved."""
    status = post(address(url))
    if status:
        try:
            return look_up_post(status[2])
        except (OSError, ValueError, http.client.HTTPException):
            pass  # X itself can still give the words.
    title, excerpt, picture = page_preview(url)
    return {key: value for key, value in (('title', title), ('excerpt', excerpt), ('cover', picture)) if value}


def page_preview(url):
    reader = Reader()
    headline = excerpt = ''
    parts = address(url)
    video = youtube_id(parts)
    try:
        if video:
            # YouTube's page metadata can be far beyond our HTML read limit.
            # Send only the video ID, and never follow URLs or HTML from oEmbed.
            query = urlencode({'url': 'https://www.youtube.com/watch?v=' + video, 'format': 'json'})
            try:
                _, raw = fetch('https://www.youtube.com/oembed?' + query, 64 * 1024)
                embed = fields(json.loads(raw))
                headline = line(embed.get('title'), 160)
                excerpt = line(embed.get('author_name'), 150)
            except (OSError, ValueError, http.client.HTTPException):
                pass  # A video that can't be embedded can still have a thumbnail.
            return headline, excerpt, cover(f'https://i.ytimg.com/vi/{video}/hqdefault.jpg')
        status = post(parts)
        if status:
            query = urlencode({'url': 'https://twitter.com/i/status/' + status[2], 'omit_script': 'true', 'dnt': 'true'})
            _, raw = fetch('https://publish.twitter.com/oembed?' + query, 64 * 1024)
            embed = json.loads(raw)
            if isinstance(embed, dict) and isinstance(embed.get('html'), str):
                reader.feed(embed['html'])
                excerpt = reader.get('p')[:3000]
                if isinstance(embed.get('author_name'), str) and embed['author_name'].strip():
                    headline = embed['author_name'][:150] + ' on X'
        else:
            page, raw = fetch(url, 256 * 1024)
            if staged_images.image_type(raw):
                return '', '', cover(page)
            reader.feed(raw.decode('utf-8', errors='replace'))
            headline = reader.get('og:title', 'twitter:title', 'title')[:160]
            excerpt = reader.get('og:description', 'twitter:description', 'description')[:1000]
            picture = reader.get('og:image:secure_url', 'og:image', 'twitter:image')
            if picture:
                return headline, excerpt, cover(urljoin(page, picture))
    except (OSError, ValueError, http.client.HTTPException):
        pass
    return headline, excerpt, None
