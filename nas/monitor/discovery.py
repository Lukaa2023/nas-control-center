#!/usr/bin/env python3
"""Read-only inventory of this host's listeners and reachable HTTP interfaces."""
import concurrent.futures, datetime, http.client, ipaddress, json, os, re, socket, ssl, subprocess
from urllib.parse import urlsplit

OUT = '/srv/nas/websites/vukyweb/nas/data/discovery.json'

def command(*args, timeout=8):
    try:
        return subprocess.check_output(args, text=True, stderr=subprocess.DEVNULL, timeout=timeout)
    except (OSError, subprocess.SubprocessError):
        return ''

def addresses():
    lan = ''
    try:
        route = json.loads(command('ip', '-j', 'route', 'get', '1.1.1.1'))[0]
        lan = route.get('prefsrc') or route.get('src') or ''
    except (ValueError, IndexError, KeyError):
        pass
    ts = {}
    try:
        ts = json.loads(command('tailscale', 'status', '--json')).get('Self', {})
    except ValueError:
        pass
    tail = next((x for x in ts.get('TailscaleIPs', []) if ':' not in x), '')
    return lan, tail, (ts.get('DNSName') or '').rstrip('.')

def containers():
    result = {}
    for line in command('docker', 'ps', '--format', '{{json .}}').splitlines():
        try:
            item = json.loads(line)
            for match in re.finditer(r'([\d.]+|\[::\]):(\d+)->(\d+)/tcp', item.get('Ports', '')):
                result[int(match.group(2))] = item.get('Names', '')
        except (ValueError, KeyError):
            continue
    return result

def listeners():
    result = {}
    for line in command('ss', '-H', '-ltnp').splitlines():
        cols = line.split()
        if len(cols) < 4: continue
        try:
            host, port = cols[3].rsplit(':', 1)
            host, port = host.strip('[]').split('%')[0], int(port)
            proc = re.search(r'users:\(\("([^"]+)"', line)
            entry = result.setdefault(port, {'hosts': set(), 'process': proc.group(1) if proc else ''})
            entry['hosts'].add(host)
        except (ValueError, IndexError):
            continue
    return result

def serve_routes():
    try: return json.loads(command('tailscale', 'serve', 'status', '--json')) or {}
    except ValueError: return {}

def check_http(host, port, path, tls):
    # Some web servers (including Transmission) do not implement HEAD.
    for method in ('HEAD', 'GET'):
        connection = None
        try:
            if tls:
                connection = http.client.HTTPSConnection(host, port, timeout=1.2, context=ssl._create_unverified_context())
            else:
                connection = http.client.HTTPConnection(host, port, timeout=1.2)
            connection.request(method, path, headers={'User-Agent':'NAS-Control-Discovery/1.0', 'Range':'bytes=0-0'})
            response = connection.getresponse()
            if method == 'HEAD' and response.status in (405, 501): continue
            return response.status, response.getheader('Location', '')
        except (OSError, http.client.HTTPException, ssl.SSLError):
            return 0, ''
        finally:
            if connection: connection.close()
    return 0, ''

def inspect(item):
    port, info, lan, tail, names = item
    proc = info['process']
    hosts = info['hosts']
    # Only inspect HTTP candidates on this host's LAN or tailnet interfaces.
    if not (hosts & {'*', '0.0.0.0', '::', lan, tail} - {''}): return None
    if proc in {'sshd', 'smbd', 'tor', 'tailscaled'} or port in {22, 53, 139, 445, 3306, 5432, 6379}: return None
    if proc == 'pihole-FTL' and port == 53: return None
    host = lan if (hosts & {'*', '0.0.0.0', '::', lan} and lan) else tail
    if not host: return None
    name = names.get(port) or {'pihole-FTL':'Pi-hole', 'jellyfin':'Jellyfin', 'llama-server':'Llama server'}.get(proc) or ('Cockpit' if port == 9090 else proc or 'Web service')
    path = {'pihole-FTL':'/admin/', 'jellyfin':'/web/', 'llama-server':'/health'}.get(proc, '/')
    order = [True, False] if port in {443, 8443, 9090, 9443} else [False, True]
    for tls in order:
        status, location = check_http(host, port, path, tls)
        if status in {0, 400} or status >= 500: continue
        if status == 404: continue
        if 300 <= status < 400 and location:
            target = urlsplit(location)
            if (not target.netloc or target.hostname == host) and target.path.startswith('/') and not target.path.startswith('//'):
                path = target.path
        scheme = 'https' if tls else 'http'
        def url(addr):
            return f'{scheme}://{addr}:{port}{path}' if addr else None
        lan_ok = bool(hosts & {'*','0.0.0.0','::',lan}) and bool(lan)
        tail_ok = bool(hosts & {'*','0.0.0.0','::',tail}) and bool(tail)
        return {'name': name, 'port': port, 'process': proc, 'kind': 'API' if proc == 'llama-server' else 'Web',
                'lan_url': url(lan) if lan_ok else None, 'tail_url': url(tail) if tail_ok else None,
                'status': status, 'path': path}
    return None

def main():
    lan, tail, dns = addresses()
    names = containers()
    ls = listeners()
    with concurrent.futures.ThreadPoolExecutor(max_workers=10) as pool:
        services = [x for x in pool.map(inspect, [(p,v,lan,tail,names) for p,v in ls.items()]) if x]
    routes = serve_routes()
    connections = []
    other = []
    for port, info in sorted(ls.items()):
        hosts = info['hosts']
        if not (hosts & {'*', '0.0.0.0', '::', lan, tail} - {''}): continue
        scheme = 'ssh' if port == 22 and info['process'] == 'sshd' else 'smb' if port == 445 and info['process'] == 'smbd' else None
        if scheme:
            for label, address in [('LAN', lan), ('Tailnet', tail)]:
                if address and hosts & {'*', '0.0.0.0', '::', address}:
                    connections.append({'name': 'SSH' if scheme == 'ssh' else 'SMB', 'label': label, 'url': scheme + '://' + address})
        elif not any(x['port'] == port for x in services):
            other.append({'port': port, 'process': names.get(port) or info['process'] or 'TCP listener'})
    output = {'updated_at': datetime.datetime.now(datetime.timezone.utc).isoformat(),
              'lan_ip':lan, 'tail_ip':tail, 'tail_dns':dns, 'services':sorted(services,key=lambda x:x['name'].lower()),
              'tailscale_routes': routes.get('Web', {}), 'funnel': routes.get('AllowFunnel', {}),
              'connections': connections, 'other_listeners': other}
    tmp = OUT + '.tmp'
    with open(tmp, 'w') as f: json.dump(output, f, indent=2); f.write('\n')
    os.chmod(tmp, 0o644)
    os.replace(tmp, OUT)

if __name__ == '__main__': main()
