<?php
require __DIR__ . '/lib/bootstrap.php';
start_nas_session();
if ($_SERVER['REQUEST_METHOD'] !== 'POST' || !csrf_valid($_POST['csrf'] ?? null)) { http_response_code(403); exit('Invalid request.'); }
$_SESSION = [];
setcookie(session_name(), '', ['expires' => time()-3600, 'path' => BASE_PATH, 'httponly' => true, 'samesite' => 'Strict']);
session_destroy();
header('Location: ' . BASE_PATH . 'login.php'); exit;
