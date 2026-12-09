import { en } from '@/content/en';
import { Layout } from '@/components/layout';
import { Action, PointMark } from '@/components/primitives';

export default function NotFound() {
  return <Layout locale="en"><div className="not-found"><PointMark/><h1>{en.ui.unavailable}</h1><p>{en.ui.unavailableBody}</p><Action href="/en/">{en.ui.home}</Action></div></Layout>;
}
export function Head() {
  return <><html lang="en" dir="ltr" data-script="latin"/><title>Page not found | MAHLA</title><meta name="robots" content="noindex, follow"/></>;
}
