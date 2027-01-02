# Postgres

A Postgres client inside Orc: find the databases on this Mac, browse their
tables and run SQL. It is off until you switch it on in Settings → Plugins,
and opens from the sidebar footer and the command palette (`Open Postgres`).
Only Orc on this Mac can open it, not a paired phone or a linked laptop.

## What it does

- **Quick start.** The first visit lists what Orc found: databases other
  plugins offer, Postgres servers on this Mac (a socket in `/tmp` or a port
  from 5432 to 5439), Docker containers running a Postgres image, and each
  `DATABASE_URL` (or `*_DATABASE_URL`) in the `.env`, `.env.local`,
  `.env.development` and `.env.development.local` files of Orc's projects.
  Nothing is saved until you open one. Later visits reopen the last one.
- **Connections.** Each saved connection is a tab, marked Local, Staging or
  Production. Add one by pasting a connection string (`postgres://` URL or
  libpq `key=value`) or filling in the fields. Test says it connected, or why not.
- **Browse.** Tables with row estimates, a table's rows with a SQL filter,
  sorting and paging, and its structure: columns, indexes and constraints.
  Browsing always runs in a read-only transaction. Rows are not editable.
- **SQL.** Run with ⌘↩, Stop cancels, Copy as CSV copies the result. Each
  connection keeps its last 20 queries. A result shows its first 1,000 rows.
- **Production.** SQL on a connection marked Production runs read-only first.
  A statement that changes data comes back asking you to confirm.

## Where things are kept

`~/.orc/postgres/connections.json` holds the connections and recent queries,
never a password. A password you type goes to the Keychain as
`orc-postgres.<id>`. A connection opened from something quick start found
keeps where its password lives instead (the project's `.env`, the Docker
container's environment or the plugin that offered it) and reads it from
there each time it connects. A project's `.env` password is read only when
you test or open that database, never during a scan.

Orc bundles pg8000. Nothing needs installing, not even `psql`. It supports
trust, password, MD5 and SCRAM-SHA-256 sign-in, including channel binding
over TLS when the server offers it. SSL can be off, preferred, required or verified.

## Offering databases from another plugin

A plugin's backend offers databases by defining `postgres_databases()`.
Quick start calls it on every scan and lists what it returns under its own
heading, tried at once:

```python
def postgres_databases(self):
    return [{
        'id': 'development',              # stable within the plugin
        'database': 'app_development',
        'host': 'localhost',              # or a socket folder such as /tmp
        'port': 5432,
        'user': 'me',
        'password': None,                 # optional; read again on each connect, never shown
        'sslmode': 'prefer',              # optional
        'name': 'app_development',        # optional, defaults to database
        'detail': 'the database main and most runs share',  # optional, after the address
        'kind': 'local',                  # optional: local, staging or production
        'group': 'App local',             # optional heading, defaults to the plugin's name
    }]
```

The heading reads "from the <plugin name> plugin". A database a plugin
offers is left out of Running on this Mac, so it is listed once. A failing
or malformed answer is left out, and the rest still list.

## Files

- `backend.py`: the `/api/postgres` routes.
- `discovery.py`: what quick start finds.
- `store.py`: saved connections, Keychain passwords and recent queries.
- `sessions.py`: open connections, browsing, SQL and the Production guard.
- `pg_wire.py`: connection strings, results and errors.
- `driver.py`: pg8000 connections, bounded text results and cancellation.
- `frontend.js`, `view.js`, `shared.js`, `postgres.css`: the screen.
