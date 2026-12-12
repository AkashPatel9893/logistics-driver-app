import { createCn } from 'cn/config';

/**
 * Class merging that knows the type scale (global.css, theme/typography.ts): without this,
 * `text-label-md text-muted` would be read as two colours and the size dropped.
 */
export const cn = createCn({
  extend: {
    classGroups: {
      'font-size': [
        {
          text: [
            'display-lg',
            'display-md',
            'display-sm',
            'display-xs',
            'heading-xxl',
            'heading-xl',
            'heading-lg',
            'heading-md',
            'heading-sm',
            'heading-xs',
            'label-lg',
            'label-md',
            'label-sm',
            'label-xs',
            'paragraph-lg',
            'paragraph-md',
            'paragraph-sm',
            'paragraph-xs',
          ],
        },
      ],
    },
  },
});
