import json, os, urllib.request, pathlib

API = "https://hoyo-codes.seria.moe/codes?game={}"
GAMES = {"genshin": "⚔️ 原神", "hyg": "🪐 プチプラネット"}
REDEEM = {
    "genshin": "https://genshin.hoyoverse.com/ja/gift?code={}",
    "hyg": "https://planet.hoyoverse.com/ja-jp/redeem?code={}",
}
STATE = pathlib.Path(__file__).parent / "state.json"

def fetch(game):
    req = urllib.request.Request(API.format(game), headers={"User-Agent": "game-code-notify"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r)["codes"]

def send(content):
    url = os.environ["DISCORD_WEBHOOK_URL"]
    data = json.dumps({"content": content[:2000], "username": "めーちゃん"}).encode()
    req = urllib.request.Request(url, data=data, method="POST",
        headers={"Content-Type": "application/json", "User-Agent": "game-code-notify"})
    with urllib.request.urlopen(req, timeout=30) as r:
        print("sent", r.status)

def main():
    state = json.loads(STATE.read_text()) if STATE.exists() else {}
    first = not state
    for game, label in GAMES.items():
        codes = fetch(game)
        seen = set(state.get(game, []))
        new = [c for c in codes if c["code"] not in seen]
        if new and not first:
            lines = [f"🎁 【{label}】新しいコードだよ！"]
            for c in new:
                lines.append(f"[`{c['code']}`]({REDEEM[game].format(c['code'])})" + (f" — {c['rewards']}" if c.get("rewards") else ""))
            send("\n".join(lines))
        state[game] = sorted(seen | {c["code"] for c in codes})
    STATE.write_text(json.dumps(state, ensure_ascii=False, indent=1))
    if first:
        send("🐑 めーちゃんです。原神とプチプラネットの新しいコードが出たら、ここに送るね！")

if __name__ == "__main__":
    main()
