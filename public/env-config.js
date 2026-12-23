// Runtime backend URL configuration (takes priority over .env / .env.production).
// Automatically points account.packyatra.com to the hosted ASP.NET Core API on
// account.packyatra.in while keeping localhost and preview environments on '/api'.
window.__APP_CONFIG__ = window.__APP_CONFIG__ || {};
if (!window.__APP_CONFIG__.API_URL && typeof window !== 'undefined') {
  var host = window.location.hostname.toLowerCase();
  if (host === 'account.packyatra.com' || host === 'www.account.packyatra.com') {
    window.__APP_CONFIG__.API_URL = 'https://account.packyatra.in/api';
  }
}
