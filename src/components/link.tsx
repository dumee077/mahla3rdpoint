import { Link as GatsbyLink } from 'gatsby';
import type { AnchorHTMLAttributes, ReactNode } from 'react';

type Props = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> & { href: string; children?: ReactNode };

// Internal routes use Gatsby's client-side router; everything else is a plain anchor.
export default function Link({ href, children, ...rest }: Props) {
  const internal = href.startsWith('/') && !href.startsWith('//');
  if (!internal) return <a href={href} {...rest}>{children}</a>;
  return <GatsbyLink to={href} {...(rest as object)}>{children}</GatsbyLink>;
}
