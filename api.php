<?php
require __DIR__ . '/lib/bootstrap.php';
start_nas_session();
require_login(true);
if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    json_response(['stats' => snapshot('stats'), 'network' => snapshot('network'),
        'docker' => snapshot('docker'), 'smart' => snapshot('smart'), 'discovery' => snapshot('discovery'), 'stress' => stress_state(),
        'server_time' => time()]);
}
if ($_SERVER['REQUEST_METHOD'] !== 'POST') json_response(['error' => 'Method not allowed.'], 405);
$body = json_decode(file_get_contents('php://input') ?: '{}', true) ?: [];
if (!csrf_valid($_SERVER['HTTP_X_CSRF_TOKEN'] ?? null)) json_response(['error' => 'Invalid request token.'], 403);
try {
    $action = $body['action'] ?? '';
    if ($action === 'probe') {
        $host = 'morrowchat.eu.cc';
        $addresses = @gethostbynamel($host) ?: [];
        $checks = [];
        foreach (['https', 'http'] as $scheme) {
            $context = stream_context_create(['http' => ['method' => 'HEAD', 'timeout' => 6, 'ignore_errors' => true, 'follow_location' => 0],
                'ssl' => ['verify_peer' => true, 'verify_peer_name' => true]]);
            $headers = @get_headers($scheme . '://' . $host . '/', false, $context);
            $checks[$scheme] = is_array($headers) ? ($headers[0] ?? 'Response received') : 'Connection or TLS check failed';
        }
        json_response(['probe' => ['host' => $host, 'addresses' => $addresses, 'checks' => $checks, 'checked_at' => time()]]);
    }
    if (!in_array($action, ['start', 'stop'], true)) json_response(['error' => 'Unknown action.'], 400);
    json_response(['stress' => stress_control($action, (int)($body['duration'] ?? 0))]);
} catch (Throwable $e) { json_response(['error' => $e->getMessage()], 400); }
