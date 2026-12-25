# Run against an EMPTY test database with the app on :3000. Creates test data.
set -e; B=http://localhost:3000; J=$(mktemp)
check(){ if echo "$2" | grep -q "$3"; then echo "PASS $1"; else echo "FAIL $1"; exit 1; fi; }
check "guest redirected" "$(curl -si $B/)" "location: /login"
check "setup form" "$(curl -s $B/login)" "Create the administrator"
check "admin created" "$(curl -si -c $J -F name=Test -F email=t@x.io -F password=longpassword1 $B/api/auth/setup)" "set-cookie"
check "zero state" "$(curl -s -b $J $B/)" "No projects yet"
check "second setup refused" "$(curl -si -F name=E -F email=e@x.io -F password=longpassword1 $B/api/auth/setup)" "location: /login"
check "wrong password" "$(curl -si -F email=t@x.io -F password=nope $B/api/auth/login)" "error=wrong"
check "cross-site blocked" "$(curl -si -H 'Origin: http://evil.test' -X POST $B/api/auth/logout)" "403"
psql "$DATABASE_URL" -qc "insert into clients(name) values('Acme'); insert into projects(client_id,name) values(1,'Site'); insert into invoices(number,client_id,project_id,amount,status) values('T-1',1,1,50000,'issued'); insert into payments(invoice_id,amount,received_on) values(1,45000,current_date)"
check "paid revenue only" "$(curl -s -b $J $B/)" "EGP 45,000"
psql "$DATABASE_URL" -qc "update users set role='member'"
if curl -s -b $J $B/ | grep -q "Total Revenue"; then echo "FAIL finance hidden"; exit 1; else echo "PASS finance hidden from member"; fi
curl -s -b $J -X POST $B/api/auth/logout -o /dev/null
check "session ended" "$(curl -si -b $J $B/)" "location: /login"
