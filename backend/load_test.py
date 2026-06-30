"""E2E Load Test - 20 concurrent users via Cloudflare Tunnel"""
import requests
import time
import concurrent.futures
import statistics

BASE = "https://startup-paradise-region-postal.trycloudflare.com"

print("=" * 60)
print("E2E LOAD TEST - 20 CONCURRENT USERS")
print(f"Target: {BASE}")
print("=" * 60)

# 1. Connectivity
print("\n--- CONNECTIVITY ---")
for path, label in [("/", "Frontend"), ("/api/auth/me/", "API (no auth)")]:
    try:
        start = time.time()
        r = requests.get(f"{BASE}{path}", timeout=10)
        print(f"  {label}: {r.status_code} ({time.time()-start:.2f}s)")
    except Exception as e:
        print(f"  {label}: FAILED - {e}")

# 2. Login
print("\n--- AUTH ---")
token = None
try:
    r = requests.post(f"{BASE}/api/auth/login/", json={
        "phone_number": "9999999999", "password": "loadtest123"
    }, timeout=10)
    data = r.json()
    token = data.get("access")
    setup = data.get("needs_password_setup") or data.get("needs_name")
    print(f"  Login: {r.status_code} (token={'yes' if token else 'no'}, setup={setup})")
except Exception as e:
    print(f"  Login: FAILED - {e}")

if not token:
    print("Cannot proceed without token.")
    exit()

headers = {"Authorization": f"Bearer {token}"}

# 3. Sequential API test
print("\n--- API ENDPOINTS (Sequential) ---")
api_eps = [
    ("/api/auth/me/", "User Info"),
    ("/api/media/files/timeline/?limit=20", "Timeline"),
    ("/api/collections/", "Collections"),
    ("/api/people/", "People"),
    ("/api/projects/my_projects/", "My Projects"),
]
for path, label in api_eps:
    try:
        start = time.time()
        r = requests.get(f"{BASE}{path}", headers=headers, timeout=15)
        print(f"  {label}: {r.status_code} ({time.time()-start:.2f}s, {len(r.content)} bytes)")
    except Exception as e:
        print(f"  {label}: FAILED - {e}")

# 4. Concurrent load: 20 users x 3 requests
print("\n--- CONCURRENT LOAD (20 users x 3 endpoints = 60 requests) ---")

def make_req(args):
    uid, path, label = args
    try:
        start = time.time()
        r = requests.get(f"{BASE}{path}", headers=headers, timeout=30)
        return {"user": uid, "ep": label, "status": r.status_code, "time": time.time()-start, "ok": r.status_code == 200}
    except Exception as e:
        return {"user": uid, "ep": label, "status": 0, "time": 0, "ok": False, "err": str(e)}

tasks = []
for uid in range(1, 21):
    tasks.append((uid, "/api/media/files/timeline/?limit=20", "Timeline"))
    tasks.append((uid, "/api/people/", "People"))
    tasks.append((uid, "/api/collections/", "Collections"))

start_all = time.time()
with concurrent.futures.ThreadPoolExecutor(max_workers=20) as ex:
    results = list(ex.map(make_req, tasks))
wall_time = time.time() - start_all

ok = [r for r in results if r["ok"]]
fail = [r for r in results if not r["ok"]]
times = [r["time"] for r in ok]

print(f"  Total: {len(results)} requests in {wall_time:.2f}s")
print(f"  Success: {len(ok)}/{len(results)} ({len(ok)*100//len(results)}%)")
if fail:
    print(f"  Failed: {len(fail)}")
    for f in fail[:5]:
        print(f"    User {f['user']} {f['ep']}: {f.get('err', f['status'])}")
if times:
    print(f"  Avg: {statistics.mean(times):.2f}s | Median: {statistics.median(times):.2f}s")
    print(f"  P95: {sorted(times)[int(len(times)*0.95)]:.2f}s | Max: {max(times):.2f}s")
    print(f"  Throughput: {len(results)/wall_time:.1f} req/s")

# Per endpoint
print("\n  Per-endpoint:")
for label in ["Timeline", "People", "Collections"]:
    ep = [r for r in ok if r["ep"] == label]
    if ep:
        et = [r["time"] for r in ep]
        print(f"    {label}: {len(ep)}/20 ok, avg={statistics.mean(et):.2f}s, max={max(et):.2f}s")

# 5. Thumbnail burst
print("\n--- THUMBNAIL BURST (20 concurrent images) ---")
try:
    r = requests.get(f"{BASE}/api/media/files/timeline/?limit=20", headers=headers, timeout=15)
    items = r.json().get("results", [])[:20]
    urls = [m["thumbnail_url"] for m in items if m.get("thumbnail_url")]

    def fetch_thumb(url):
        try:
            start = time.time()
            r = requests.get(f"{BASE}{url}", headers=headers, timeout=15)
            return {"ok": r.status_code == 200, "time": time.time()-start, "size": len(r.content)}
        except:
            return {"ok": False, "time": 0, "size": 0}

    start_t = time.time()
    with concurrent.futures.ThreadPoolExecutor(max_workers=20) as ex:
        tres = list(ex.map(fetch_thumb, urls))
    t_wall = time.time() - start_t

    tok = [t for t in tres if t["ok"]]
    if tok:
        tt = [t["time"] for t in tok]
        ts = sum(t["size"] for t in tok)
        print(f"  {len(tok)}/{len(tres)} ok in {t_wall:.2f}s")
        print(f"  Avg: {statistics.mean(tt):.2f}s | Max: {max(tt):.2f}s")
        print(f"  Data: {ts/1024:.0f} KB ({ts/1024/t_wall:.0f} KB/s)")
    else:
        print(f"  All {len(tres)} failed")
except Exception as e:
    print(f"  FAILED: {e}")

# Verdict
print("\n" + "=" * 60)
print("VERDICT")
print("=" * 60)
sr = len(ok) / len(results) * 100 if results else 0
at = statistics.mean(times) if times else 99
mx = max(times) if times else 99

issues = []
if sr < 95: issues.append(f"Failure rate: {100-sr:.0f}%")
if at > 3: issues.append(f"Slow avg: {at:.1f}s (should be <3s)")
if mx > 15: issues.append(f"Very slow max: {mx:.1f}s")
if len(fail) > 3: issues.append(f"{len(fail)} failed requests")

if not issues:
    print("PASS - Cloudflare tunnel handles 20 concurrent users fine")
    print("Tunnel is production-viable for this user count.")
else:
    print("ISSUES:")
    for i in issues:
        print(f"  - {i}")
    if sr >= 80 and at < 5:
        print("\nUsable but with some latency. Acceptable for real-world use.")
    else:
        print("\nNot recommended for production at this concurrency level.")
