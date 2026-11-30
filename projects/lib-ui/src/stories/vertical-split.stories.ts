import type { Meta, StoryObj } from '@storybook/angular';

import { VerticalSplit } from '../lib/vertical-split/vertical-split';

// Content projection requires a template render; args bind through the props.
const meta: Meta<VerticalSplit> = {
  title: 'Layout/VerticalSplit',
  component: VerticalSplit,
  tags: ['autodocs'],
  render: (args) => ({
    props: args,
    template: `
      <lib-vertical-split [storageKey]="storageKey" style="height: 320px; display: block">
        <div left-pane>Left pane — tree goes here</div>
        <div right-pane>Right pane — list goes here</div>
      </lib-vertical-split>
    `,
  }),
};

export default meta;
type Story = StoryObj<VerticalSplit>;

export const Default: Story = {
  args: {
    storageKey: 'story',
  },
};
