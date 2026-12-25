<?php
declare(strict_types=1);
const BASE_PATH = '/nas/';
const DATA_PATH = __DIR__ . '/../data/';
const AUTH_FILE = __DIR__ . '/../.htpasswd';
function start_nas_session(): void {
    if (session_status() === PHP_SESSION_ACTIVE) return;
    ini_set('session.use_strict_mode', '1');
    session_name('nas_control');
    session_set_cookie_params([
        'lifetime' => 0, 'path' => BASE_PATH, 'httponly' => true,
        'secure' => !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off',
        'samesite' => 'Strict'
    ]);
    session_start();
    if (empty($_SESSION['csrf'])) $_SESSION['csrf'] = bin2hex(random_bytes(32));
    header('Cache-Control: no-store');
    header('X-Content-Type-Options: nosniff');
    header('Referrer-Policy: same-origin');
    header('X-Frame-Options: DENY');
    header("Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
}
function authenticated(): bool {
    return isset($_SESSION['user'], $_SESSION['last']) && time() - (int)$_SESSION['last'] < 1800;
}
function require_login(bool $api = false): void {
    if (!authenticated()) {
        if ($api) json_response(['error' => 'Please sign in again.'], 401);
        header('Location: ' . BASE_PATH . 'login.php'); exit;
    }
    $_SESSION['last'] = time();
}
function json_response(array $body, int $code = 200): never {
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($body, JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE); exit;
}
function csrf_valid(?string $token): bool {
    return is_string($token) && isset($_SESSION['csrf']) && hash_equals($_SESSION['csrf'], $token);
}
function h(string $s): string { return htmlspecialchars($s, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); }
function private_dir(): string {
    $dir = sys_get_temp_dir() . '/nas-control-' . substr(hash('sha256', __DIR__), 0, 20);
    if (!is_dir($dir) && !mkdir($dir, 0700, true) && !is_dir($dir)) throw new RuntimeException('Private storage unavailable.');
    return $dir;
}
function verify_user(string $user, string $password): bool {
    $lines = @file(AUTH_FILE, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
    if (!$lines) return false;
    foreach ($lines as $line) {
        [$name, $hash] = array_pad(explode(':', $line, 2), 2, '');
        if (hash_equals($name, $user) && password_verify($password, $hash)) return true;
    }
    return false;
}
function login_attempt(string $user, string $password): string {
    $path = private_dir() . '/login-' . hash('sha256', $_SERVER['REMOTE_ADDR'] ?? 'unknown');
    $f = fopen($path, 'c+');
    if (!$f || !flock($f, LOCK_EX)) return 'Sign-in is temporarily unavailable.';
    $state = json_decode(stream_get_contents($f) ?: '{}', true) ?: [];
    if (($state['until'] ?? 0) <= time()) $state = ['count' => 0, 'until' => time() + 300];
    if (($state['count'] ?? 0) >= 8) { flock($f, LOCK_UN); fclose($f); return 'Too many attempts. Try again in a few minutes.'; }
    $ok = verify_user($user, $password);
    $state['count'] = $ok ? 0 : ($state['count'] ?? 0) + 1;
    rewind($f); ftruncate($f, 0); fwrite($f, json_encode($state)); fflush($f); flock($f, LOCK_UN); fclose($f);
    if (!$ok) { usleep(250000); return 'The username or password is incorrect.'; }
    session_regenerate_id(true);
    $_SESSION = ['user' => $user, 'last' => time(), 'csrf' => bin2hex(random_bytes(32))];
    return '';
}
function snapshot(string $name): ?array {
    if (!in_array($name, ['stats', 'network', 'docker', 'smart', 'discovery'], true)) return null;
    $raw = @file_get_contents(DATA_PATH . $name . '.json');
    if ($raw === false) return null;
    $data = json_decode($raw, true);
    return is_array($data) ? $data : null;
}
function stress_state(): array {
    $file = private_dir() . '/stress.json';
    $state = json_decode(@file_get_contents($file) ?: '{}', true) ?: [];
    if (($state['status'] ?? '') === 'running') {
        $pid = (int)($state['pid'] ?? 0);
        $cmd = $pid > 1 ? @file_get_contents('/proc/' . $pid . '/cmdline') : false;
        $valid = is_string($cmd) && str_contains($cmd, realpath(__DIR__ . '/stress-worker.php')) && str_contains($cmd, (string)($state['token'] ?? 'invalid'));
        if (!$valid) {
            $state['status'] = 'finished';
            $state['ended'] = time();
            stress_save($state);
        }
    }
    unset($state['token'], $state['pid']);
    return $state ?: ['status' => 'idle'];
}
function stress_save(array $state): void {
    $file = private_dir() . '/stress.json';
    $tmp = $file . '.' . bin2hex(random_bytes(4));
    file_put_contents($tmp, json_encode($state), LOCK_EX); rename($tmp, $file);
}
function stress_control(string $action, int $duration = 0): array {
    $dir = private_dir();
    $lock = fopen($dir . '/stress.lock', 'c+');
    if (!$lock || !flock($lock, LOCK_EX)) throw new RuntimeException('Could not lock stress test.');
    try {
        $current = json_decode(@file_get_contents($dir . '/stress.json') ?: '{}', true) ?: [];
        $pid = (int)($current['pid'] ?? 0);
        $cmd = $pid > 1 ? @file_get_contents('/proc/' . $pid . '/cmdline') : false;
        $valid = ($current['status'] ?? '') === 'running' && is_string($cmd)
            && str_contains($cmd, realpath(__DIR__ . '/stress-worker.php'))
            && str_contains($cmd, (string)($current['token'] ?? 'invalid'));
        if ($action === 'stop') {
            if ($valid && function_exists('posix_kill')) posix_kill($pid, 15);
            if ($valid) { $current['status'] = 'stopped'; $current['ended'] = time(); stress_save($current); }
        } elseif ($action === 'start') {
            if ($valid) throw new RuntimeException('A stress test is already running.');
            if (!in_array($duration, [5, 15, 30, 60], true)) throw new RuntimeException('Invalid duration.');
            if (!function_exists('exec') || !function_exists('posix_kill') || !is_executable('/usr/local/bin/php')) throw new RuntimeException('Stress testing is unavailable on this server.');
            $token = bin2hex(random_bytes(16));
            $worker = realpath(__DIR__ . '/stress-worker.php');
            $command = '/usr/local/bin/php ' . escapeshellarg($worker) . ' ' . escapeshellarg($token) . ' ' . $duration . ' > /dev/null 2>&1 & echo $!';
            $out = []; exec($command, $out, $code);
            $pid = (int)($out[0] ?? 0);
            if ($code !== 0 || $pid < 2) throw new RuntimeException('Could not start the worker.');
            stress_save(['status' => 'running', 'pid' => $pid, 'token' => $token, 'started' => time(), 'duration' => $duration]);
        }
    } finally { flock($lock, LOCK_UN); fclose($lock); }
    return stress_state();
}
