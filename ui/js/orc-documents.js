// Drag and pointer events stop at the edge of a framed artifact. Listen
// inside each same-origin document, including replacements on navigation.
export function onOrcDocument(listen) {
  const seen = new WeakSet();
  function attach(frame) {
    let doc;
    try { doc = frame.contentDocument; } catch { return; }
    if (doc?.documentElement) visit(doc);
  }
  function visit(doc) {
    if (seen.has(doc)) return;
    seen.add(doc);
    listen(doc, doc !== document);
    doc.addEventListener('load', event => {
      if (event.target.tagName === 'IFRAME') attach(event.target);
    }, true);
    for (const frame of doc.getElementsByTagName('iframe')) attach(frame);
  }
  visit(document);
}
