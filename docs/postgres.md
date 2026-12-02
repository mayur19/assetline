# PostgreSQL for the ledger tests

The ledger and its concurrency scenarios need a PostgreSQL server you can
throw away. Use a dedicated database: the tests drop and recreate the ledger
tables every run.

```sh
createdb assetline_test
export ASSETLINE_PG_URL=postgres://localhost/assetline_test
```

## Connections

Every scenario runs 1,000 clients, each with its own connection. Raise the
limit and restart the server:

```
# postgresql.conf
max_connections = 1100
shared_buffers = 1GB
```

The runner checks `max_connections` before it starts and reports the scenario
as BLOCKED if it is below 1,010.

## Without a server

`npm test` skips the database test when `ASSETLINE_PG_URL` is not set, and
`npm run concurrency` reports every scenario as BLOCKED.
`npm run concurrency -- --self-check` runs the scenarios against the in-memory
reference ledger and needs no database.
