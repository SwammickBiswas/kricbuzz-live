import json, time, psycopg
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
password=Path('/run/secrets/monitor').read_text().strip()
class Handler(BaseHTTPRequestHandler):
 def do_GET(self):
  if self.path!='/metrics':
   return self.send_error(404)
  start=time.monotonic()
  try:
   with psycopg.connect(host=Path('/run/secrets/pg_host').read_text().strip(),dbname='neondb',user='kb_monitor',password=password,sslmode='verify-full',sslrootcert='/etc/ssl/certs/ca-certificates.crt',connect_timeout=9,autocommit=True,prepare_threshold=None) as conn:
    with conn.transaction():
     conn.execute("SET LOCAL statement_timeout='6s'")
     data=conn.execute('SELECT kb_metrics.snapshot()').fetchone()[0]
   rows=['kb_pg_'+k+' '+str(float(v)) for k,v in data.items()]
   rows.append('kb_pg_up 1')
  except Exception as e:
   print(type(e).__name__,str(e).replace(password,'***')[:240],flush=True)
   rows=['kb_pg_up 0']
  rows.append('kb_pg_probe_seconds '+str(time.monotonic()-start))
  body=('\n'.join(rows)+'\n').encode()
  self.send_response(200)
  self.send_header('Content-Type','text/plain; version=0.0.4')
  self.end_headers()
  self.wfile.write(body)
 def log_message(self,*args): pass
HTTPServer(('0.0.0.0',9187),Handler).serve_forever()
