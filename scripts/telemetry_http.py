"""Pinned, read-only Cloudflare analytics transport for the Finansas pilot."""
import hashlib
import json
import urllib.request


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def validate_target(cfg):
    db, = cfg["d1_databases"]
    if (cfg["name"]!="sistema-control-finansas-piloto" or db["database_name"]!=cfg["name"]
            or db["binding"]!="DB" or db["database_id"]!="01c75917-b1ef-4ea1-ab78-eca102a8a707"
            or hashlib.sha256(cfg["account_id"].encode()).hexdigest() !=
            "fba1d5be73abca9c9013491848df5f432102df3b263519aab87caef66dad5800"):
        raise ValueError("Target mismatch")
    return db


def read(query, variables, token):
    req=urllib.request.Request("https://api.cloudflare.com/client/v4/graphql",method="POST",
        headers={"Content-Type":"application/json"},
        data=json.dumps({"query":query,"variables":variables}).encode())
    req.add_unredirected_header("Authorization","Bearer "+token)
    with urllib.request.build_opener(NoRedirect()).open(req,timeout=20) as response:
        return json.load(response)
