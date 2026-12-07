<?php
// يستقبل طلب إرسال إشعار من المدير ويرسله لجوال الموظف.
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
function out($code, $arr) { http_response_code($code); echo json_encode($arr, JSON_UNESCAPED_UNICODE); exit; }

if ($_SERVER['REQUEST_METHOD'] !== 'POST') out(200, ['ok' => true, 'configured' => is_file(__DIR__ . '/push-config.php'), 'php' => PHP_VERSION, 'openssl' => function_exists('openssl_pkey_derive'), 'curl' => function_exists('curl_init'), 'circles' => true]);
if (!is_file(__DIR__ . '/push-config.php')) out(500, ['ok' => false, 'error' => 'no-config']);
require __DIR__ . '/push-config.php';
require __DIR__ . '/push-lib.php';

$in = json_decode(file_get_contents('php://input'), true);
if (!is_array($in) || empty($in['token']) || empty($in['subscription'])) out(400, ['ok' => false, 'error' => 'bad-request']);

$uid = verify_firebase_token($in['token'], PUSH_PROJECT_ID, google_certs(sys_get_temp_dir() . '/aca-google-certs.json'));
if (!$uid) out(401, ['ok' => false, 'error' => 'auth']);
$isManager = (PUSH_MANAGER_UID === '' || $uid === PUSH_MANAGER_UID);

function cut($t, $n) { return function_exists('mb_substr') ? mb_substr($t, 0, $n, 'UTF-8') : substr($t, 0, $n * 2); }
$kind = (string)($in['kind'] ?? '');
$title = cut((string)($in['title'] ?? 'مشروع جديد'), 80);
$body = cut((string)($in['body'] ?? ''), 160);
// الموظف يقدر يرسل نوعين فقط (بدأ العمل / جاهز للمراجعة) بعناوين ثابتة
if (!$isManager) {
    $kind = $kind === 'start' ? 'start' : 'review';
    $title = $kind === 'start' ? 'بدأ العمل على مشروع' : 'مشروع جاهز للمراجعة';
}
// كل نوع له دائرة ملونة قبل العنوان وبعده، وأيقونة بلون مختلف
$styles = ['start' => ['🟢', 'icons/n-start.png'], 'rev' => ['🟣', 'icons/n-rev.png'], 'review' => ['🟠', 'icons/n-review.png'], 'new' => ['🟢', 'icons/n-start.png'], 'final' => ['✅', 'icons/n-start.png']];
$icon = 'icons/icon-192.png';
if (isset($styles[$kind])) { $title = $styles[$kind][0] . ' ' . $title . ' ' . $styles[$kind][0]; $icon = $styles[$kind][1]; }
$tag = preg_replace('/[^\p{L}\p{N}_-]/u', '', cut((string)($in['tag'] ?? 'aca'), 60)) ?: 'aca';
$payload = json_encode(['title' => $title, 'body' => $body, 'tag' => $tag, 'icon' => $icon, 'url' => './'], JSON_UNESCAPED_UNICODE);
try {
    $r = webpush_send($in['subscription'], $payload, PUSH_PRIVATE_PEM, PUSH_PUBLIC_KEY, PUSH_SUBJECT);
} catch (Exception $e) { out(400, ['ok' => false, 'error' => $e->getMessage()]); }
out(200, ['ok' => $r['code'] >= 200 && $r['code'] < 300, 'status' => $r['code'], 'gone' => in_array($r['code'], [404, 410]), 'detail' => $r['error'] ?: $r['resp']]);
