import csv
import os
from pathlib import Path
import yaml
import snowflake.connector
profiles_path = Path.home() / ".dbt" / "profiles.yml"
with open(profiles_path, "r", encoding="utf-8") as f:
    profiles = yaml.safe_load(f)
prof = next(iter(profiles.values()))
target_name = prof.get("target", "dev")
cfg = prof["outputs"][target_name]
conn_args = {
    "account": cfg["account"],
    "user": cfg["user"],
    "role": cfg.get("role"),
    "warehouse": cfg["warehouse"],
    "database": cfg["database"],
    "schema": cfg.get("schema", "PUBLIC"),
}
if cfg.get("password"):
    conn_args["password"] = cfg["password"]
if cfg.get("private_key_path"):
    conn_args["private_key_file"] = cfg["private_key_path"]
if cfg.get("private_key_passphrase"):
    conn_args["private_key_file_pwd"] = cfg["private_key_passphrase"]
conn = snowflake.connector.connect(**{k: v for k, v in conn_args.items() if v})
cur = conn.cursor()
cur.execute("SELECT * FROM PUBLIC.FCT_STORE_H3_GRID ORDER BY STORE_ID, HOUR_OF_DAY, UNIQUE_VISITORS DESC")
headers = [col[0].lower() for col in cur.description]
rows = cur.fetchall()
cur.close()
conn.close()
for out_path in ["viz/fct_store_h3_grid.csv", "geopulse-ui/public/fct_store_h3_grid.csv"]:
    with open(out_path, "w", newline="", encoding="utf-8") as f:
        writer = csv.writer(f)
        writer.writerow(headers)
        writer.writerows(rows)
    print(f"Exported {len(rows)} rows -> {out_path}")
