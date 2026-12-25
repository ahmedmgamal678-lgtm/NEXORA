# Old data survives migration 002. Needs an EMPTY test database.
set -e
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -f db/migrations/001_foundation.sql -c "create table migrations(name text primary key); insert into migrations values('001_foundation.sql');
insert into clients(name) values('Old'); insert into projects(client_id,name,status) values(1,'Old','delivered');
insert into transactions(project_id,type,amount,status,paid_on) values(1,'income',700,'paid',current_date),(1,'income',300,'pending',null),(1,'expense',200,'paid',current_date)"
node scripts/migrate.mjs
R=$(psql "$DATABASE_URL" -tAc "select invoiced,received,expenses,profit from project_finance")
[ "$R" = "1000.00|700.00|200.00|500.00" ] && echo "PASS upgrade keeps totals" || { echo "FAIL $R"; exit 1; }
