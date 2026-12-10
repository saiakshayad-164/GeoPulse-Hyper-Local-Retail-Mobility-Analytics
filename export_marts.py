import csv
from pathlib import Path
import yaml
import snowflake.connector
profiles_path = Path.home() / ".dbt" / "profiles.yml"
with open(profiles_path, "r", encoding="utf-8") as f:
    profiles = yaml.safe_load(f)
prof = next(iter(profiles.values()))
cfg = prof["outputs"][prof.get("target", "dev")]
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
exports = {
    "fct_store_cannibalization.csv": "SELECT * FROM PUBLIC.FCT_STORE_CANNIBALIZATION ORDER BY CANNIBALIZATION_RATE_PCT DESC",
    "fct_store_footfall.csv": "SELECT * FROM PUBLIC.FCT_STORE_FOOTFALL",
}
for filename, query in exports.items():
    try:
        cur.execute(query)
        headers = [col[0].lower() for col in cur.description]
        rows = cur.fetchall()
        for folder in ["viz", "geopulse-ui/public"]:
            out_path = f"{folder}/{filename}"
            with open(out_path, "w", newline="", encoding="utf-8") as f:
                writer = csv.writer(f)
                writer.writerow(headers)
                writer.writerows(rows)
        print(f"Exported {len(rows)} rows -> {filename} ({', '.join(headers[:6])}...)")
    except Exception as e:
        print(f"Skipped {filename}: {e}")
cur.close()
conn.close()
