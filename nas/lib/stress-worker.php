<?php
// This worker is CLI-only and exits automatically after the selected limit.
if (PHP_SAPI !== 'cli' || !isset($argv[1], $argv[2]) || !preg_match('/^[a-f0-9]{32}$/', $argv[1])) exit(1);
$duration = (int)$argv[2];
if (!in_array($duration, [5, 15, 30, 60], true)) exit(1);
$end = hrtime(true) + $duration * 1000000000;
$value = random_bytes(32);
while (hrtime(true) < $end) {
    for ($i = 0; $i < 1000; $i++) $value = hash('sha256', $value, true);
}
