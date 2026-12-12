// @ts-check
import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';

export default defineConfig({
  site: 'https://filippolcr.github.io',
  base: '/ai-master',
  integrations: [
    starlight({
      title: 'AI Master',
      description: 'One lesson a day to master AI adoption and daily AI usage at work.',
      social: [{ icon: 'github', label: 'GitHub', href: 'https://github.com/filippolcr/ai-master' }],
      sidebar: [
        { label: 'Start here', items: [{ label: 'Welcome', slug: '' }, { label: 'Curriculum', slug: 'curriculum' }] },
        { label: 'Lessons', items: [{ autogenerate: { directory: 'lessons' } }] },
      ],
    }),
  ],
});
