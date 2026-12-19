// @vitest-environment jsdom
import { createRef } from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { QuickCapture } from '../../src/features/tasks/TaskView';
import { inbox } from '../../src/domain/model';

afterEach(cleanup);

it('captures by keyboard with only a title and resets the input', async () => {
  const user = userEvent.setup();
  const create = vi.fn();
  render(<QuickCapture lists={[inbox]} listId="inbox" today={null} input={createRef()} create={create} />);
  const title = screen.getByRole<HTMLInputElement>('textbox', { name: 'Task title' });
  await user.type(title, '  Book train  {Enter}');
  expect(create).toHaveBeenCalledWith({ title: 'Book train', listId: 'inbox', dueDate: null, priority: 'none', notes: '', subtasks: [] });
  expect(title.value).toBe('');
});
