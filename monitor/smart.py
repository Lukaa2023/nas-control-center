#!/usr/bin/env python3
"""Discover physical disks on every run and collect SMART without waking sleeping drives."""
import datetime, json, os, shutil, subprocess

OUT = '/srv/nas/websites/vukyweb/nas/data/smart.json'

def run(args, timeout=30):
    try:
        p = subprocess.run(args, capture_output=True, text=True, timeout=timeout)
        return json.loads(p.stdout) if p.stdout.strip() else {}
    except (OSError, ValueError, subprocess.SubprocessError):
        return {}

def mounts(node):
    return [x for x in node.get('mountpoints', []) or [] if x] + [
        m for child in node.get('children', []) for m in mounts(child)]

def collect(disk):
    path = disk['path']
    data = run([shutil.which('smartctl') or '/usr/sbin/smartctl', '-j', '-a', '-n', 'standby,0', path])
    points = mounts(disk)
    label = 'System drive' if '/' in points else 'NAS storage' if '/srv/nas' in points else disk.get('model') or disk['name']
    attrs = {a.get('id'): a.get('raw', {}).get('value') for a in data.get('ata_smart_attributes', {}).get('table', [])}
    def metric(n):
        v = attrs.get(n)
        return int(v) if isinstance(v, (int, float)) else None
    nvme = data.get('nvme_smart_health_information_log', {})
    temp = data.get('temperature', {}).get('current')
    passed = data.get('smart_status', {}).get('passed')
    sleeping = any('STANDBY' in str(m.get('string', '')).upper() or 'SLEEP' in str(m.get('string', '')).upper()
                   for m in data.get('smartctl', {}).get('messages', []))
    metrics = dict(reallocated_sectors=metric(5), power_on_hours=data.get('power_on_time', {}).get('hours', metric(9)),
                   reported_uncorrectable=metric(187), load_cycle_count=metric(193), pending_sectors=metric(197),
                   offline_uncorrectable=metric(198), udma_crc_errors=metric(199))
    warnings, critical = [], []
    if passed is False: critical.append('SMART health check failed')
    elif passed is None and not sleeping: warnings.append('SMART health unavailable')
    for key in ('reallocated_sectors','reported_uncorrectable','pending_sectors','offline_uncorrectable','udma_crc_errors'):
        if (metrics[key] or 0) > 0: warnings.append(key.replace('_',' ').capitalize() + ': ' + str(metrics[key]))
    if nvme.get('critical_warning', 0): critical.append('NVMe critical warning')
    if temp is not None and temp >= 60: critical.append('High temperature: ' + str(temp) + '°C')
    elif temp is not None and temp >= 50: warnings.append('Elevated temperature: ' + str(temp) + '°C')
    if (metrics['load_cycle_count'] or 0) >= 250000: warnings.append('High load-cycle count')
    status = 'critical' if critical else 'sleeping' if sleeping else 'warning' if warnings else 'healthy' if passed is True else 'unknown'
    return dict(label=label, device=path, model=data.get('model_name') or data.get('model_number') or disk.get('model') or disk['name'],
                serial=data.get('serial_number') or disk.get('serial'), capacity_bytes=disk.get('size'),
                smart_passed=passed, temperature_c=temp, status=status, warnings=warnings, critical_alerts=critical, **metrics)

def main():
    blocks = run(['lsblk','-J','-b','-o','NAME,PATH,TYPE,SIZE,MODEL,SERIAL,MOUNTPOINTS']).get('blockdevices', [])
    drives = {}
    for disk in blocks:
        if disk.get('type') != 'disk' or not disk.get('path'): continue
        try: drives[disk['name']] = collect(disk)
        except Exception as e:
            drives[disk['name']] = dict(label=disk['name'], device=disk['path'], status='unknown', warnings=[str(e)], critical_alerts=[])
    result = dict(updated_at=datetime.datetime.now(datetime.timezone.utc).isoformat(), interval_seconds=300, drives=drives)
    tmp = OUT + '.tmp'
    with open(tmp, 'w') as f: json.dump(result, f, indent=2); f.write('\n'); f.flush(); os.fsync(f.fileno())
    os.chmod(tmp, 0o644); os.replace(tmp, OUT)

if __name__ == '__main__': main()
