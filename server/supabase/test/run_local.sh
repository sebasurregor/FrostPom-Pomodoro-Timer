#!/usr/bin/env bash
# Crea una base de datos temporal, carga el esquema dos veces, corre las pruebas y ensaya una copia y su restauración.
# Uso: PGHOST=localhost PGPORT=5432 PGUSER=postgres ./server/supabase/test/run_local.sh
set -euo pipefail
cd "$(dirname "$0")" # rutas relativas: la carpeta del proyecto puede llevar espacios
export PGCLIENTENCODING=UTF8
DB="frostpom_test_$$"
TMP="$(mktemp -d)"
createdb "$DB"
trap 'dropdb --if-exists "$DB"; dropdb --if-exists "${DB}_copia"; rm -rf "$TMP"' EXIT
sql() { psql -v ON_ERROR_STOP=1 -q -X "$@"; }
foto() { pg_dump --schema-only --no-owner -d "$1" | grep -vE '^(--|\\(un)?restrict)|SET \(pg_attver=' | tr -d '\r'; }

sql -d "$DB" -f local_auth_stub.sql
sql -d "$DB" -f ../schema.sql
foto "$DB" > "$TMP/uno.sql"
sql -d "$DB" -f ../schema.sql
foto "$DB" > "$TMP/dos.sql"
diff "$TMP/uno.sql" "$TMP/dos.sql" && echo 'OK  correr schema.sql otra vez no cambia nada'

sql -v nombres_file="../../../tests/_nombres.json" -d "$DB" -f tests.sql
sql -d "$DB" -f limpieza.sql

# Ensayo de restauración: copia → base vacía → las mismas filas en cada tabla y el mismo esquema
filas() {
  psql -X -At -d "$1" -c "select format('select %L || count(*) || '' '' || coalesce(md5(string_agg(t::text, ''|'' order by t::text)), '''') from %I.%I t', schemaname || '.' || tablename || ' ', schemaname, tablename) from pg_tables where schemaname in ('auth', 'private') order by 1" \
    | tr -d '\r' | while IFS= read -r q; do psql -X -At -d "$1" -c "$q" </dev/null; done
}
inicio=$(date +%s)
pg_dump -Fc --no-owner -d "$DB" -f "$TMP/copia.dump"
createdb "${DB}_copia"
pg_restore --exit-on-error --no-owner -d "${DB}_copia" "$TMP/copia.dump"
fin=$(($(date +%s) - inicio))
filas "$DB" > "$TMP/a.txt"; filas "${DB}_copia" > "$TMP/b.txt"
test -s "$TMP/a.txt"
diff "$TMP/a.txt" "$TMP/b.txt"
foto "$DB" > "$TMP/tres.sql"; foto "${DB}_copia" > "$TMP/cuatro.sql"
diff "$TMP/tres.sql" "$TMP/cuatro.sql"
echo "OK  copia y restauración: $(wc -l < "$TMP/a.txt" | tr -d ' ') tablas con las mismas filas y el mismo esquema, en $fin s"
