<?php
require __DIR__ . '/lib/bootstrap.php';
start_nas_session();
require_login();
?>
<!doctype html>
<html lang="en" data-theme="light">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="csrf-token" content="<?= h($_SESSION['csrf']) ?>">
<title>NAS Control</title>
<link rel="icon" type="image/x-icon" href="assets/server.ico">
<link rel="stylesheet" href="assets/control.css?v=<?= filemtime(__DIR__ . '/assets/control.css') ?>">
<script defer src="assets/theme.js"></script><script defer src="assets/control.js?v=<?= filemtime(__DIR__ . '/assets/control.js') ?>"></script>
</head>
<body>
<header class="top"><div class="top-inner">
  <a class="brand" href="#system"><span class="mark" aria-hidden="true">▤</span> NAS Control</a>
  <div class="actions"><span id="live" class="live"><i></i>Connecting</span>
    <a id="remote-link" class="button" target="_blank" rel="noopener noreferrer" hidden>Public HTTPS ↗</a>
    <a id="tail-link" class="button" target="_blank" rel="noopener noreferrer" hidden>Tailnet ↗</a>
    <button class="button" data-theme-toggle aria-label="Switch appearance"><span class="sun">☼</span><span class="moon">☾</span></button>
    <form method="post" action="logout.php"><input type="hidden" name="csrf" value="<?= h($_SESSION['csrf']) ?>"><button class="button" aria-label="Sign out" title="Sign out">↪</button></form>
  </div>
</div>
<nav class="jump top-inner" aria-label="Dashboard sections"><a href="#system" aria-current="location">System</a><a href="#storage">Storage</a><a href="#network">Network</a><a href="#services">Services</a></nav>
</header>
<main class="container">
  <div class="heading" id="system"><div><h1>NAS overview</h1><p id="subtitle">Connecting to your server…</p></div><span class="refresh">Refreshes automatically</span></div>
  <div id="dashboard" class="dashboard">
    <div id="metrics-slot"><section class="panel">Loading dashboard…</section></div>
    <div class="grid two">
      <section id="activity-slot" class="panel"></section>
      <section class="panel" id="storage"></section>
    </div>
    <section class="panel" id="network"></section>
    <section class="panel" id="services"></section>
  </div>
  <footer>NAS Control · Private workspace</footer>
</main>
<dialog id="test-dialog"><form method="dialog" class="close"><button class="button" aria-label="Close">×</button></form>
  <h2>CPU stress test</h2><p>Run one CPU worker for a limited time. Other workloads may slow down temporarily.</p>
  <label for="duration">Duration</label><select id="duration"><option value="5">5 seconds</option><option value="15" selected>15 seconds</option><option value="30">30 seconds</option><option value="60">60 seconds</option></select>
  <div class="dialog-actions"><button class="button" id="cancel-test">Cancel</button><button class="button primary" id="start-test">Start test</button></div>
</dialog>
<div id="toast" class="toast" role="status"></div>
</body></html>
