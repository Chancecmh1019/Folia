// electron/qq/credentialCookies.cjs
// QQ 音樂登入態的 Cookie 名：寫日誌時只去掉它們的值（electron/debug/redactCredentials.cjs）。

module.exports = [
    'qqmusic_key', 'qm_keyst', 'psrf_qqaccess_token', 'psrf_qqrefresh_token', 'psrf_access_token',
    'wxaccess_token', 'wxrefresh_token', 'qqmusic_session',
];
