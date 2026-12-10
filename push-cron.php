<?php
// تذكير الموظفين «متبقي يومين على التسليم».
// يعمل من Cron على الاستضافة (سطر الأوامر فقط)، مرة أو أكثر في اليوم، ولا يرسل التذكير للمشروع أكثر من مرة.
if (PHP_SAPI !== 'cli') { http_response_code(403); exit; }
if (!defined('PUSH_PROJECT_ID')) require __DIR__ . '/push-config.php';
require_once __DIR__ . '/push-lib.php';

const FB_API_KEY = 'AIzaSyBzsDdKMuXtOCPHKb8Fybs5HfDFAdiTDrM'; // مفتاح الويب العام (نفس firebase-config.js)

function logl($m) { echo '[' . date('Y-m-d H:i:s') . '] ' . $m . "\n"; }

function http_json($method, $url, $body = null, $token = null) {
    if (isset($GLOBALS['__http'])) return ($GLOBALS['__http'])($method, $url, $body, $token);
    $h = ['Content-Type: application/json'];
    if ($token) $h[] = 'Authorization: Bearer ' . $token;
    $ch = curl_init($url);
    curl_setopt_array($ch, [CURLOPT_CUSTOMREQUEST => $method, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 20, CURLOPT_HTTPHEADER => $h]);
    if ($body !== null) curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($body, JSON_UNESCAPED_UNICODE));
    $r = curl_exec($ch); $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE); curl_close($ch);
    return [$code, json_decode((string)$r, true)];
}

function cron_login() {
    $base = 'https://identitytoolkit.googleapis.com/v1/accounts:';
    $payload = ['email' => PUSH_CRON_EMAIL, 'password' => PUSH_CRON_PASSWORD, 'returnSecureToken' => true];
    list($c, $j) = http_json('POST', $base . 'signInWithPassword?key=' . FB_API_KEY, $payload);
    if ($c === 200 && !empty($j['idToken'])) return $j['idToken'];
    $err = $j['error']['message'] ?? ('http ' . $c);
    if (in_array($err, ['EMAIL_NOT_FOUND', 'INVALID_LOGIN_CREDENTIALS'], true)) {
        // أول تشغيل: أنشئ حساب التذكير (له صلاحية قراءة فقط بحسب القواعد)
        list($c2, $j2) = http_json('POST', $base . 'signUp?key=' . FB_API_KEY, $payload);
        if ($c2 === 200 && !empty($j2['idToken'])) { logl('تم إنشاء حساب التذكير ' . PUSH_CRON_EMAIL); return $j2['idToken']; }
        $err = ($j2['error']['message'] ?? ('http ' . $c2)) === 'EMAIL_EXISTS' ? 'كلمة سر حساب التذكير غير صحيحة (PUSH_CRON_PASSWORD)' : ($j2['error']['message'] ?? $err);
    }
    throw new Exception('login failed: ' . $err);
}

function fstr($fields, $k) { return isset($fields[$k]['stringValue']) ? (string)$fields[$k]['stringValue'] : ''; }

function run_reminders($send = null) {
    $send = $send ?: function ($sub, $payload) { return webpush_send($sub, $payload, PUSH_PRIVATE_PEM, PUSH_PUBLIC_KEY, PUSH_SUBJECT); };
    $dry = in_array('--dry', $GLOBALS['argv'] ?? [], true);
    $d = new DateTime('now', new DateTimeZone('Africa/Tripoli')); $d->modify('+2 days'); $target = $d->format('Y-m-d');
    logl('مشاريع موعد تسليمها ' . $target);
    $token = cron_login();
    $db = 'https://firestore.googleapis.com/v1/projects/' . PUSH_PROJECT_ID . '/databases/(default)/documents';
    list($c, $rows) = http_json('POST', $db . ':runQuery', ['structuredQuery' => [
        'from' => [['collectionId' => 'projects']],
        'where' => ['fieldFilter' => ['field' => ['fieldPath' => 'due'], 'op' => 'EQUAL', 'value' => ['stringValue' => $target]]],
    ]], $token);
    if ($c !== 200 || !is_array($rows)) throw new Exception('query failed: http ' . $c . ' ' . json_encode($rows, JSON_UNESCAPED_UNICODE));
    $stateFile = __DIR__ . '/push-state.json';
    $state = is_file($stateFile) ? (json_decode(file_get_contents($stateFile), true) ?: []) : [];
    foreach ($state as $k => $ts) if ($ts < time() - 14 * 86400) unset($state[$k]);
    $sent = 0;
    foreach ($rows as $row) {
        if (empty($row['document'])) continue;
        $doc = $row['document']; $f = $doc['fields'] ?? [];
        $id = basename($doc['name']); $status = fstr($f, 'status'); $uid = fstr($f, 'assignee');
        if ($uid === '' || in_array($status, ['done', 'review'], true)) continue;
        if ((int)($f['testAt']['integerValue'] ?? 0) > 0) continue; // العد متوقف بانتظار رد الشركة
        $key = $id . '|' . $target;
        if (isset($state[$key])) continue;
        list($pc, $pd) = http_json('GET', $db . '/push/' . rawurlencode($uid), null, $token);
        $subs = [];
        foreach (($pd['fields']['subs']['mapValue']['fields'] ?? []) as $v) { $j = json_decode($v['stringValue'] ?? '', true); if (is_array($j) && !empty($j['endpoint'])) $subs[$j['endpoint']] = $j; }
        if (!empty($pd['fields']['sub']['stringValue'])) { $j = json_decode($pd['fields']['sub']['stringValue'], true); if (is_array($j) && !empty($j['endpoint'])) $subs[$j['endpoint']] = $j; }
        if ($pc !== 200 || !$subs) { logl('لا يوجد اشتراك إشعارات للموظف في مشروع ' . fstr($f, 'name')); continue; }
        $client = fstr($f, 'client');
        $payload = json_encode([
            'title' => '🔴 متبقي يومين 🔴', 'body' => fstr($f, 'name') . ($client !== '' ? ' · ' . $client : ''),
            'tag' => 'due-' . $id, 'icon' => 'icons/n-due.png', 'url' => './',
        ], JSON_UNESCAPED_UNICODE);
        if ($dry) { logl('(تجربة) سيُرسل: ' . $payload); continue; }
        $okAny = false;
        foreach ($subs as $sub) {
            try { $r = $send($sub, $payload); } catch (Exception $e) { logl('فشل الإرسال: ' . $e->getMessage()); continue; }
            if ($r['code'] >= 200 && $r['code'] < 300) $okAny = true;
            else logl('رفضت خدمة الإشعارات (' . $r['code'] . ') لمشروع ' . fstr($f, 'name') . ' ' . $r['resp']);
        }
        if ($okAny) { $state[$key] = time(); $sent++; logl('أُرسل تذكير: ' . fstr($f, 'name')); }
    }
    if (!$dry) @file_put_contents($stateFile, json_encode($state));
    logl('تم. عدد التذكيرات: ' . $sent);
    return $sent;
}

if (!defined('PUSH_CRON_TEST')) {
    try { run_reminders(); } catch (Exception $e) { logl('خطأ: ' . $e->getMessage()); exit(1); }
}
