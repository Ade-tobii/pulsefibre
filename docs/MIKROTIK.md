# Connecting the MikroTik to PulseFibre

Before the MikroTik, PulseFibre runs in **manual mode**: it keeps the records and tells you what to allow or block on the MTN router. After this guide it runs in **mikrotik mode**, where it controls access, data caps, speed limits and connection history automatically.

Nothing in the app is rebuilt for the switch. You change three settings and restart. Tenants, plans, payments and expiry dates all carry over.

---

## 1. How it fits together

```
 Internet
    │
 MTN 5G router / ODU ──(LAN cable)──▶ ether1  MikroTik hAP ax²  ◀── UPS (12V or PoE)
                                        │
                                        ├─ Wi-Fi "PulseFibre"  → tenants' phones & laptops
                                        │    └─ hotspot login page (tenant username + password)
                                        │
                                        └─ WireGuard tunnel (outgoing, works behind MTN CGNAT)
                                                │
                                   Cloud server (VPS) running PulseFibre
                                   ├─ dashboard you open from anywhere
                                   └─ API calls the MikroTik at https://10.10.10.2 over the tunnel
```

**Why a tunnel?** MTN's network doesn't allow incoming connections (CGNAT), so the server can't reach your home directly. The MikroTik connects *out* to the server over WireGuard, and the server then reaches the router back through that encrypted link.

**What the app controls on the MikroTik (RouterOS v7 REST API):**

| PulseFibre | MikroTik |
|---|---|
| Tenant | `/ip hotspot user` named after the tenant's Wi-Fi username (e.g. `flat-2-ada`) |
| Plan speed + device limit | `/ip hotspot user profile` (`rate-limit`, `shared-users`), e.g. `pf-10m-3m-3d` |
| Data cap (Lite / Plus / top-ups) | the user's `limit-bytes-total`. **The router enforces it itself**, even if the server is offline |
| Expiry | the app disables the user at expiry; a router script (step 6) is a backup if the server is unreachable |
| Live sessions / connection history | polled from `/ip hotspot active` every minute |
| Data usage | polled from user counters every 2 minutes |

---

## 2. What to buy

- **MikroTik hAP ax²** (recommended), or the **hAP ax lite** if budget is tight. You need RouterOS **7.10 or newer**; new units ship with it. Run `/system package update install` after setup.
- A **mini DC UPS** with an output matching the hAP ax² input (it takes a 12–28V DC barrel jack or PoE-in on ether1). Check the power adapter label and the spec sheet for the actual draw before choosing the UPS size. If it also powers the MTN unit, use a UPS with **two outputs**.
- One short ethernet cable (MTN router LAN port → MikroTik ether1).

---

## 3. Prepare the cloud server side (one time)

On the VPS that runs PulseFibre (Ubuntu):

```bash
sudo apt install -y wireguard
wg genkey | sudo tee /etc/wireguard/server.key | wg pubkey | sudo tee /etc/wireguard/server.pub
sudo chmod 600 /etc/wireguard/server.key
```

Create `/etc/wireguard/wg0.conf`. Fill in the MikroTik public key after step 4:

```ini
[Interface]
Address = 10.10.10.1/24
ListenPort = 51820
PrivateKey = <contents of /etc/wireguard/server.key>

[Peer]
# PulseFibre MikroTik
PublicKey = <MikroTik public key from step 4>
AllowedIPs = 10.10.10.2/32
```

```bash
sudo ufw allow 51820/udp        # and open UDP 51820 in the cloud provider's firewall
sudo systemctl enable --now wg-quick@wg0
```

---

## 4. Configure the MikroTik

1. Plug MTN router LAN → MikroTik **ether1**, and power on.
2. Connect a laptop to MikroTik **ether2** and open **WinBox** or `http://192.168.88.1`. Log in as `admin`; on a new unit the password is on the sticker. Set a strong admin password.
3. Open **New Terminal** and paste the script below *in sections*, reading the comments. Replace every `<…>`.

```routeros
# ── Basics ───────────────────────────────────────────────────────────────
/system identity set name=pulsefibre-gw
# Expiry times from PulseFibre are UTC; keep the router clock in UTC so the backup script compares correctly.
/system clock set time-zone-autodetect=no time-zone-name=UTC
/system ntp client set enabled=yes servers=time.cloudflare.com,pool.ntp.org

# ── Internet from the MTN router ─────────────────────────────────────────
/ip dhcp-client add interface=ether1 disabled=no comment="WAN from MTN"
/ip firewall nat add chain=srcnat out-interface=ether1 action=masquerade comment="PulseFibre NAT"

# ── Tenant network (Wi-Fi + spare LAN ports on one bridge) ───────────────
/interface bridge add name=bridge-pf
/interface bridge port add bridge=bridge-pf interface=ether2
/interface bridge port add bridge=bridge-pf interface=ether3
# horizon=1 on both radios: devices on Wi-Fi can't reach each other across the bridge (see isolation below)
/interface bridge port add bridge=bridge-pf interface=wifi1 horizon=1
/interface bridge port add bridge=bridge-pf interface=wifi2 horizon=1
/ip address add address=10.5.50.1/24 interface=bridge-pf
/ip pool add name=pf-pool ranges=10.5.50.10-10.5.50.250
/ip dhcp-server add name=pf-dhcp interface=bridge-pf address-pool=pf-pool lease-time=1h
/ip dhcp-server network add address=10.5.50.0/24 gateway=10.5.50.1 dns-server=10.5.50.1
/ip dns set allow-remote-requests=yes servers=1.1.1.1,8.8.8.8

# Wi-Fi: OPEN network. Anyone can join, but nothing loads until they sign in on the hotspot page.
# client-isolation stops strangers on the open Wi-Fi from seeing tenants' phones and laptops.
/interface wifi set [find default-name=wifi1] configuration.ssid=PulseFibre configuration.country=Nigeria     security.authentication-types="" datapath.client-isolation=yes disabled=no
/interface wifi set [find default-name=wifi2] configuration.ssid=PulseFibre configuration.country=Nigeria     security.authentication-types="" datapath.client-isolation=yes disabled=no
# Optional, test first: "Enhanced Open" encrypts the air link with no password. Only keep it if every
# tenant's phone still connects. Older phones may not support it.
# /interface wifi set [find default-name=wifi1] security.authentication-types=owe

# ── Hotspot (the login page tenants see) ─────────────────────────────────
/ip hotspot profile add name=pf-profile hotspot-address=10.5.50.1 dns-name=login.pulsefibre.net \
    login-by=http-chap,http-pap,cookie http-cookie-lifetime=3d
/ip hotspot add name=pf-hotspot interface=bridge-pf address-pool=pf-pool profile=pf-profile disabled=no
# Your own devices can skip the login page:
# /ip hotspot ip-binding add mac-address=<your phone MAC> type=bypassed comment="owner"

# ── WireGuard tunnel to the PulseFibre server ────────────────────────────
/interface wireguard add name=wg-pf listen-port=13231
/ip address add address=10.10.10.2/24 interface=wg-pf
/interface wireguard peers add interface=wg-pf public-key="<server.pub from step 3>" \
    endpoint-address=<VPS public IP> endpoint-port=51820 allowed-address=10.10.10.1/32 persistent-keepalive=25s
# Print the MikroTik public key and put it in the VPS wg0.conf [Peer] section:
/interface wireguard print

# ── API user for PulseFibre (REST over HTTPS, only from the tunnel) ──────
/certificate add name=pf-ca common-name=pulsefibre-ca key-usage=key-cert-sign,crl-sign
/certificate sign pf-ca
/certificate add name=pf-www common-name=10.10.10.2
/certificate sign pf-www ca=pf-ca
/ip service set www-ssl certificate=pf-www disabled=no address=10.10.10.0/24
/ip service set api disabled=yes
/ip service set api-ssl disabled=yes
/ip service set telnet disabled=yes
/ip service set ftp disabled=yes
/user group add name=pf-api policy=read,write,api,rest-api,test,!ftp,!ssh,!telnet,!winbox,!web,!policy,!sensitive,!reboot,!password,!sniff,!romon
/user add name=pulsefibre-api group=pf-api address=10.10.10.1/32 password="<long random password>"

# ── Firewall: only the tunnel may manage the router ──────────────────────
/ip firewall filter
add chain=input action=accept connection-state=established,related comment="pf: established"
add chain=input action=accept protocol=udp dst-port=13231 comment="pf: wireguard"
add chain=input action=accept in-interface=wg-pf src-address=10.10.10.1 comment="pf: server via tunnel"
add chain=input action=accept in-interface=bridge-pf protocol=udp dst-port=53,67 comment="pf: DNS/DHCP for tenants"
add chain=input action=accept in-interface=bridge-pf protocol=tcp dst-port=53,64872-64875 comment="pf: DNS/hotspot"
add chain=input action=accept in-interface=ether2 comment="pf: admin laptop on ether2 (remove when done)"
add chain=input action=drop in-interface=!wg-pf comment="pf: drop the rest"
```

4. Copy the MikroTik public key into the VPS `wg0.conf`, then run `sudo systemctl restart wg-quick@wg0`. From the VPS, `ping 10.10.10.2` should answer.
5. Check the REST API from the VPS:
   ```bash
   curl -k -u pulsefibre-api:'<password>' https://10.10.10.2/rest/system/resource
   ```

---

## 5. Switch PulseFibre to MikroTik mode

In `backend/.env.production` on the server:

```env
NETWORK_MODE=mikrotik
MIKROTIK_URL=https://10.10.10.2
MIKROTIK_USERNAME=pulsefibre-api
MIKROTIK_PASSWORD=<the password from step 4>
MIKROTIK_TLS_INSECURE=true   # self-signed router certificate, only reachable through the tunnel
```

```bash
docker compose -f docker-compose.prod.yml up -d api
```

Within 5 minutes the reconcile job creates a hotspot user for every tenant with an active plan, with the right speed, device limit and data cap. You can also press **Refresh from router** on the Overview page. Then check:

- [ ] Overview → Network card says **MikroTik … online**
- [ ] `/ip hotspot user print` on the router lists `flat-…` users with `pf:` comments
- [ ] A tenant connects to *PulseFibre* Wi-Fi, the login page opens, and their username/password works (shown on their tenant page under **Wi-Fi login**)
- [ ] After a few minutes they appear in **Connected right now**, and data usage starts showing
- [ ] **Lite, Plus and Top-up** are now selectable when recording a payment
- [ ] On the MTN router, turn off its own Wi-Fi (or rename it to a private one for yourself) so tenants only use PulseFibre

Tell tenants: *"Connect to the PulseFibre Wi-Fi (no password). A sign-in page pops up; log in with the username and password I send you."* Send the login details from their tenant page.

**What a newcomer sees:** they join the open network, and their phone's "Sign in to network" sheet opens the PulseFibre page. Nothing else loads. The page shows prices, a **Join on WhatsApp** button and a link to the full plan list (`/join`), all allowed before payment by the walled garden.

---

## 5b. Install the PulseFibre Wi-Fi login pages

The [hotspot/](../hotspot/) folder holds the branded pages tenants see: `login.html` (with the terms checkbox), `terms.html`, `alogin.html` (just connected), `status.html` (data left, signed-in info), and `logout.html`.

`terms.html` is generated from the same terms text as the web portal. After editing `frontend/src/features/portal/terms.json`, run `node hotspot/build-terms.mjs`, bump the version in `login.html` and in `backend/src/modules/portal/portal.service.js` (a test checks all three agree), then re-upload.

1. Set your details once:
   - `login.html`: set `PORTAL` (e.g. `https://admin.pulsefibre.ng`) and `OWNER_WHATSAPP` (international format, e.g. `2348031234567`).
   - `status.html`: set `PORTAL_URL` (e.g. `https://admin.pulsefibre.ng/my`).
2. In WinBox → **Files**, open the `hotspot` folder and drag these five files in, replacing the defaults. Keep the router's own `md5.js`; the login page uses it so passwords never cross the Wi-Fi in clear text.
3. Let tenants reach the portal even when their plan has run out, so they can see what to renew:
   ```routeros
   # The portal (/join for newcomers, /my for customers) and WhatsApp work before anyone has paid.
   /ip hotspot walled-garden add dst-host=admin.pulsefibre.ng comment="PulseFibre portal"
   /ip hotspot walled-garden add dst-host=wa.me comment="WhatsApp buy links"
   /ip hotspot walled-garden add dst-host=*.whatsapp.com comment="WhatsApp buy links"
   ```

To preview the pages on a computer: `node hotspot/preview.mjs`, then open `hotspot/.preview/index.html`.

## 5c. Hotspot-sharing detection (automatic)

Nothing to configure by hand. Once in MikroTik mode, PulseFibre:
- puts time-pass users (Unlimited, Day Pass) in the `pf-unmetered` address list through their hotspot profile;
- creates four `/ip firewall raw` rules (comments `pf:sharing-watch-63/127`, `pf:sharing-block-63/127`) that catch packets arriving with TTL 63/127, which means they passed through a phone or laptop hotspot;
- every 2 minutes, reads the `pf-sharing` list, flags the tenant and gives you a WhatsApp warning to send.

Data plans and Flexi bundles aren't checked: sharing them only uses up the tenant's own data.

Start in **Watch only** (Overview → Network card) for a week or two. Check the flags look right (a tenant with a Wi-Fi extender would also show up), then switch to **Block**.

## 6. Backup expiry enforcement on the router

PulseFibre disables expired users itself. This script also disables them if the server can't be reached, for example during a VPS outage. It reads the `exp=` time that PulseFibre writes into each user's comment.

```routeros
/system script add name=pf-expire policy=read,write,test source={
  :local d [/system clock get date]
  :local t [/system clock get time]
  :local now [:tonum ([:pick $d 0 4].[:pick $d 5 7].[:pick $d 8 10].[:pick $t 0 2].[:pick $t 3 5])]
  :foreach u in=[/ip hotspot user find where comment~"^pf:" disabled=no] do={
    :local c [/ip hotspot user get $u comment]
    :local p [:find $c "exp="]
    :if ([:typeof $p] != "nil") do={
      :local e [:pick $c ($p + 4) ($p + 20)]
      :local exp [:tonum ([:pick $e 0 4].[:pick $e 5 7].[:pick $e 8 10].[:pick $e 11 13].[:pick $e 14 16])]
      :if ($now >= $exp) do={
        :local name [/ip hotspot user get $u name]
        /ip hotspot user disable $u
        /ip hotspot active remove [find user=$name]
        :log info ("pulsefibre: expired " . $name)
      }
    }
  }
}
/system scheduler add name=pf-expire interval=5m start-time=startup on-event=pf-expire
```

(Requires RouterOS 7.10+, where the date prints as `2026-11-22`.)

---

## 7. Things to verify in the first week

1. **Usage counters.** PulseFibre counts usage as *the user's stored counters plus their open sessions*, because RouterOS adds a session's bytes to the user when the session closes. Compare one tenant's usage in PulseFibre with `/ip hotspot user print stats` after a session ends. If usage looks doubled, tell me and I'll flip the calculation; it's one function, `readCounters` in `backend/src/network/mikrotik.controller.js`.
2. **Speeds.** Run a speed test from a Lite (5 Mbps) and an Unlimited (10 Mbps) login. You should see roughly those caps.
3. **Fair sharing at night.** If the line gets slow at peak hours, add a PCQ queue so busy users can't crowd out others. Ask me for the queue tree config.
4. **Power cut.** Unplug mains and confirm the UPS keeps the MTN unit and the MikroTik both up, and for how long.

## Troubleshooting

| Symptom | Check |
|---|---|
| Network card says "MikroTik unreachable: ETIMEDOUT" | `ping 10.10.10.2` from the VPS. If it fails, check the WireGuard keys, VPS UDP 51820, and the router's internet. |
| `NETWORK_AUTH_FAILED` | API user's password or `address=10.10.10.1/32` restriction; the group must include `rest-api` |
| Tenant shows "router sync failed" | The message on their page says why; press **Retry now**. The reconcile job retries every 5 minutes. |
| Login page doesn't appear | The device must be on PulseFibre Wi-Fi; try opening `http://login.pulsefibre.net`. |
