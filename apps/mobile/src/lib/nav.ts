import { router } from 'expo-router';

/** Go back, or land on the home tab when there is no history (deep link, page reload on the web). */
export function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}
