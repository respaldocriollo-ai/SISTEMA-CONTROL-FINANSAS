"""Interactive pilot-only registration. No token in argv, logs, env or files."""
import getpass
import http.client
import json
import re
import sys
import warnings

HOST = "sistema-control-finansas-piloto.mundo-aventuras-saber.workers.dev"
PATH = "/api/v1/telegram/webhook"
URL = "https://" + HOST + PATH


def post(host, path, data, headers=None):
    client = http.client.HTTPSConnection(host, timeout=12)
    try:
        client.request("POST", path, json.dumps(data), {"Content-Type": "application/json", **(headers or {})})
        response = client.getresponse()
        return response.status, json.loads(response.read(65536))
    finally:
        client.close()


def register(username, token, secret, transport=post):
    if not (re.fullmatch(r"[a-z][a-z0-9_]{1,28}bot", username, re.I)
            and re.fullmatch(r"[0-9]+:[a-zA-Z0-9_-]{30,100}", token)
            and re.fullmatch(r"[a-zA-Z0-9_-]{32,256}", secret)):
        raise ValueError()

    def api(method, data=None):
        status, body = transport("api.telegram.org", "/bot"+token+"/"+method, data or {})
        if status != 200 or body.get("ok") is not True:
            raise ValueError()
        return body["result"]

    if api("getMe")["username"].lower() != username.lower():
        raise ValueError()
    current = api("getWebhookInfo")["url"]
    if current and current != URL:
        raise ValueError()
    # Empty event exercises secret verification without creating a chat.
    status, _ = transport(HOST, PATH, {})
    if status != 403:
        raise ValueError()
    status, body = transport(HOST, PATH, {}, {"X-Telegram-Bot-Api-Secret-Token": secret})
    if status != 200 or body.get("ok") is not True:
        raise ValueError()
    if api("setWebhook", {"url": URL, "secret_token": secret, "allowed_updates": ["message"],
                          "drop_pending_updates": False}) is not True or api("getWebhookInfo")["url"] != URL:
        raise ValueError()


if __name__ == "__main__":
    if len(sys.argv) != 2 or not sys.stdin.isatty():
        sys.exit("Usa una terminal privada y solo el nombre público sin @ como argumento.")
    warnings.simplefilter("error", getpass.GetPassWarning)
    try:
        register(sys.argv[1], getpass.getpass("Token de BotFather: "), getpass.getpass("Secreto del webhook del piloto: "))
    except (Exception, KeyboardInterrupt):
        sys.exit("Registro sin verificar. Comprueba el bot, el webhook anterior, el piloto y sus secretos.")
    print("Destino del piloto verificado. Prueba el vínculo desde Mi Telegram.")
