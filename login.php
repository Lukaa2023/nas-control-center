<?php
require __DIR__ . '/lib/bootstrap.php';
start_nas_session();
if (authenticated()) { header('Location: ' . BASE_PATH); exit; }
$error = '';
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    if (!csrf_valid($_POST['csrf'] ?? null)) $error = 'Your sign-in page expired. Please try again.';
    else $error = login_attempt(substr((string)($_POST['username'] ?? ''), 0, 100), substr((string)($_POST['password'] ?? ''), 0, 1024));
    if ($error === '') { header('Location: ' . BASE_PATH); exit; }
}
?>
<!doctype html>
<html lang="en" data-theme="light">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Sign in · NAS Control</title>
<link rel="icon" type="image/x-icon" href="assets/server.ico">
<link rel="stylesheet" href="assets/app.css"><script defer src="assets/theme.js"></script>
</head>
<body class="login-body">
<div class="login-wrap">
  <div class="brand login-brand"><span class="brand-mark" aria-hidden="true"><svg viewBox="0 0 32 32"><rect x="6" y="6" width="20" height="8" rx="2"/><rect x="6" y="18" width="20" height="8" rx="2"/><path d="M10 10h1m4 0h7m-12 12h1m4 0h7"/></svg></span><span>NAS Control<small>Home infrastructure</small></span></div>
  <main class="login-card">
    <div class="login-kicker"><span class="dot"></span> Private workspace</div>
    <h1>Sign in</h1><p class="muted">Access your NAS dashboard and system controls.</p>
    <?php if ($error): ?><p class="form-error" role="alert"><?= h($error) ?></p><?php endif; ?>
    <form method="post" class="login-form">
      <input type="hidden" name="csrf" value="<?= h($_SESSION['csrf']) ?>">
      <label for="username">Username</label><input id="username" name="username" autocomplete="username" required autofocus maxlength="100">
      <label for="password">Password</label><input id="password" type="password" name="password" autocomplete="current-password" required maxlength="1024">
      <button class="primary" type="submit">Sign in <span aria-hidden="true">→</span></button>
    </form>
    <?php if (empty($_SERVER['HTTPS']) || $_SERVER['HTTPS'] === 'off'): ?><p class="security-note">Use a trusted private connection. HTTPS is recommended for sign-in.</p><?php endif; ?>
  </main>
  <button type="button" class="theme-login" data-theme-toggle>Switch appearance</button>
</div>
</body></html>
