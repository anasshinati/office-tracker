<?php
// مكتبة صغيرة لإرسال إشعارات Web Push (RFC 8291 + VAPID RFC 8292) بدون أي إضافات.

function b64u_enc($s) { return rtrim(strtr(base64_encode($s), '+/', '-_'), '='); }
function b64u_dec($s) { return base64_decode(strtr($s, '-_', '+/') . str_repeat('=', (4 - strlen($s) % 4) % 4)); }

function der_to_raw_sig($der, $len = 32) {
    // DER: 30 len 02 rlen r 02 slen s
    $pos = 2; if (ord($der[1]) & 0x80) $pos += ord($der[1]) & 0x7f;
    $rl = ord($der[$pos + 1]); $r = substr($der, $pos + 2, $rl); $pos += 2 + $rl;
    $sl = ord($der[$pos + 1]); $s = substr($der, $pos + 2, $sl);
    $r = str_pad(ltrim($r, "\0"), $len, "\0", STR_PAD_LEFT);
    $s = str_pad(ltrim($s, "\0"), $len, "\0", STR_PAD_LEFT);
    return $r . $s;
}

function vapid_jwt($endpoint, $privPem, $subject) {
    $u = parse_url($endpoint);
    $aud = $u['scheme'] . '://' . $u['host'] . (isset($u['port']) ? ':' . $u['port'] : '');
    $h = b64u_enc(json_encode(['typ' => 'JWT', 'alg' => 'ES256']));
    $c = b64u_enc(json_encode(['aud' => $aud, 'exp' => time() + 12 * 3600, 'sub' => $subject], JSON_UNESCAPED_SLASHES));
    $sig = '';
    if (!openssl_sign("$h.$c", $sig, $privPem, OPENSSL_ALGO_SHA256)) throw new Exception('vapid sign failed');
    return "$h.$c." . b64u_enc(der_to_raw_sig($sig));
}

function webpush_encrypt($payload, $uaPublicB64, $authB64) {
    $uaPub = b64u_dec($uaPublicB64); $auth = b64u_dec($authB64);
    if (strlen($uaPub) !== 65 || $uaPub[0] !== "\x04" || strlen($auth) < 16) throw new Exception('bad subscription keys');
    $eph = openssl_pkey_new(['curve_name' => 'prime256v1', 'private_key_type' => OPENSSL_KEYTYPE_EC]);
    $d = openssl_pkey_get_details($eph)['ec'];
    $asPub = "\x04" . str_pad($d['x'], 32, "\0", STR_PAD_LEFT) . str_pad($d['y'], 32, "\0", STR_PAD_LEFT);
    $spki = hex2bin('3059301306072a8648ce3d020106082a8648ce3d030107034200') . $uaPub;
    $peer = openssl_pkey_get_public("-----BEGIN PUBLIC KEY-----\n" . chunk_split(base64_encode($spki), 64, "\n") . "-----END PUBLIC KEY-----\n");
    if (!$peer) throw new Exception('bad ua key');
    $secret = openssl_pkey_derive($peer, $eph, 32);
    if ($secret === false) throw new Exception('ecdh failed');
    $ikm = hash_hkdf('sha256', $secret, 32, "WebPush: info\0" . $uaPub . $asPub, $auth);
    $salt = random_bytes(16);
    $cek = hash_hkdf('sha256', $ikm, 16, "Content-Encoding: aes128gcm\0", $salt);
    $nonce = hash_hkdf('sha256', $ikm, 12, "Content-Encoding: nonce\0", $salt);
    $tag = '';
    $ct = openssl_encrypt($payload . "\x02", 'aes-128-gcm', $cek, OPENSSL_RAW_DATA, $nonce, $tag, '', 16);
    if ($ct === false) throw new Exception('encrypt failed');
    return $salt . pack('N', 4096) . chr(65) . $asPub . $ct . $tag;
}

function endpoint_allowed($url) {
    $u = parse_url($url);
    if (!$u || ($u['scheme'] ?? '') !== 'https' || empty($u['host'])) return false;
    $h = strtolower($u['host']);
    foreach (['fcm.googleapis.com', 'web.push.apple.com', 'push.services.mozilla.com', 'notify.windows.com', 'push.apple.com'] as $ok) {
        if ($h === $ok || substr($h, -strlen('.' . $ok)) === '.' . $ok) return true;
    }
    return false;
}

function webpush_send($sub, $payload, $privPem, $pubB64, $subject) {
    $ep = $sub['endpoint'] ?? '';
    if (!endpoint_allowed($ep)) throw new Exception('endpoint not allowed');
    $body = webpush_encrypt($payload, $sub['keys']['p256dh'] ?? '', $sub['keys']['auth'] ?? '');
    $jwt = vapid_jwt($ep, $privPem, $subject);
    $ch = curl_init($ep);
    curl_setopt_array($ch, [
        CURLOPT_POST => true, CURLOPT_POSTFIELDS => $body, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 15,
        CURLOPT_HTTPHEADER => [
            'Authorization: vapid t=' . $jwt . ', k=' . $pubB64,
            'Content-Encoding: aes128gcm', 'Content-Type: application/octet-stream',
            'TTL: 86400', 'Urgency: high', 'Content-Length: ' . strlen($body),
        ],
    ]);
    $resp = curl_exec($ch); $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE); $err = curl_error($ch); curl_close($ch);
    return ['code' => $code, 'error' => $err, 'resp' => is_string($resp) ? substr($resp, 0, 300) : ''];
}

// تحقق من توكن Firebase (RS256) وأعد uid أو null
function verify_firebase_token($jwt, $projectId, $certs) {
    $p = explode('.', $jwt); if (count($p) !== 3) return null;
    $hdr = json_decode(b64u_dec($p[0]), true); $c = json_decode(b64u_dec($p[1]), true);
    if (!$hdr || !$c || ($hdr['alg'] ?? '') !== 'RS256' || empty($hdr['kid']) || empty($certs[$hdr['kid']])) return null;
    $pub = openssl_pkey_get_public($certs[$hdr['kid']]); if (!$pub) return null;
    if (openssl_verify($p[0] . '.' . $p[1], b64u_dec($p[2]), $pub, OPENSSL_ALGO_SHA256) !== 1) return null;
    $now = time();
    if (($c['aud'] ?? '') !== $projectId || ($c['iss'] ?? '') !== 'https://securetoken.google.com/' . $projectId) return null;
    if (($c['exp'] ?? 0) < $now || ($c['iat'] ?? 0) > $now + 300 || empty($c['sub'])) return null;
    return $c['sub'];
}

function google_certs($cacheFile) {
    if (is_file($cacheFile) && filemtime($cacheFile) > time() - 3600) { $j = json_decode(file_get_contents($cacheFile), true); if ($j) return $j; }
    $ch = curl_init('https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com');
    curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 10]);
    $r = curl_exec($ch); curl_close($ch);
    $j = json_decode((string)$r, true);
    if ($j) { @file_put_contents($cacheFile, $r); return $j; }
    if (is_file($cacheFile)) return json_decode(file_get_contents($cacheFile), true) ?: [];
    return [];
}
