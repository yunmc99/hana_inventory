import { type Href, type useRouter } from 'expo-router';

/** Goes back, or to the given page when this one was opened by its address. */
export const goBack = (router: ReturnType<typeof useRouter>, home: Href) => (router.canGoBack() ? router.back() : router.replace(home));
