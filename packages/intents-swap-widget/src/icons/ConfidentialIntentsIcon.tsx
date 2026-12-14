import { MaskPrivacy } from './MaskPrivacy';

/** A dark disc with the privacy mask: readable on light and dark backgrounds. */
export const ConfidentialIntentsIcon = () => (
  <span className="flex h-full w-full items-center justify-center rounded-full bg-sw-gray-950 text-sw-gray-50">
    <MaskPrivacy size={8} />
  </span>
);
