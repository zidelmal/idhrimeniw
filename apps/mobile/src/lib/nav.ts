import { router } from 'expo-router';

/** Go back, or land on the home tab when there is no history (deep link, page reload on the web). */
export function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

let stamp = 0;

/** A new value on every call: lets the same filter be sent to Operations again after it was changed there. */
export function nextStamp(): string {
  stamp += 1;
  return String(stamp);
}
