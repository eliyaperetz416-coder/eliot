// "How do you identify?" (v1.53, a friend's request; OUR DESIGN): man / woman / prefer not to say. Used in onboarding and in the profile.
import { t } from '../core/i18n.mjs';
import { segmented } from './components.js';

export const identityPicker = (value, onChange) => segmented({
  label: t('ob.identity'), value, onChange,
  options: [{ value: 'm', label: t('ob.identity.m') }, { value: 'f', label: t('ob.identity.f') }, { value: 'x', label: t('ob.identity.x') }],
});
