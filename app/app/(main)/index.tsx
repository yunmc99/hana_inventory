import { Redirect } from 'expo-router';

/** The dashboard takes this place once orders exist. */
export default function First() {
  return <Redirect href="/stock" />;
}
