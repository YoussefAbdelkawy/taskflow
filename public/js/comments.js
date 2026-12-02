/* global api, layout, ui */
// FR4 + FR10 comments thread in #comments on task.html?id=…: read the thread, add a comment
// (Ctrl/Cmd+Enter sends), and edit in place or delete your own (US10-3). The server decides who
// may edit or delete; the buttons only appear on your own comments for convenience.
(() => {
  const taskId = new URLSearchParams(location.search).get('id');
  const section = document.getElementById('comments');
  const commentUrl = `/tasks/${encodeURIComponent(taskId)}/comments`;
  const PREVIEW_LENGTH = 80; // how much of a comment the delete confirm quotes
  const SKELETON_ROWS = 2;
  const dateTime = new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

  let user = null;
  let comments = [];

  const heading = ui.el('h2', { className: 'font-medium', text: 'Comments' });
  const thread = ui.el('div', {
    className: 'mt-3 overflow-hidden rounded-lg border bg-card',
    attrs: { 'aria-live': 'polite' },
  });

  // The "Add a comment" form
  const form = ui.el('form', { className: 'mt-3 grid gap-2' });
  const content = ui.el('textarea', {
    className: 'textarea',
    attrs: { id: 'comment-content', name: 'content', rows: '3', maxlength: '2000' },
  });
  const formError = ui.el('p', {
    className: 'text-sm text-destructive empty:hidden',
    attrs: { role: 'alert' },
  });
  const send = ui.el('button', {
    className: 'btn',
    text: 'Comment',
    attrs: { type: 'submit', 'data-size': 'sm' },
  });
  form.append(
    ui.el('label', {
      className: 'sr-only',
      text: 'Add a comment',
      attrs: { for: 'comment-content' },
    }),
    content,
    formError,
    ui.el(
      'div',
      { className: 'flex items-center justify-between gap-3' },
      ui.el(
        'span',
        { className: 'text-xs text-muted-foreground' },
        ui.el('kbd', { className: 'kbd', text: 'Ctrl' }),
        ' + ',
        ui.el('kbd', { className: 'kbd', text: 'Enter' }),
        ' to send',
      ),
      send,
    ),
  );
  content.placeholder = 'Add a comment…';

  // Ctrl+Enter (Cmd+Enter on a Mac) submits the form the text box is in
  const isSendKey = (event) => event.key === 'Enter' && (event.ctrlKey || event.metaKey);

  function iconButton({ label, iconName, onClick }) {
    const button = ui.el(
      'button',
      {
        className: 'btn',
        attrs: {
          type: 'button',
          'data-variant': 'ghost',
          'data-size': 'icon-sm',
          'aria-label': label,
          title: label,
        },
      },
      ui.icon(iconName),
    );
    button.addEventListener('click', onClick);
    return button;
  }

  function header(comment) {
    const time = ui.el('time', {
      text: dateTime.format(new Date(comment.createdAt)),
      attrs: { datetime: comment.createdAt },
    });
    const edited = comment.editedAt
      ? ui.el('span', {
          text: '· edited',
          attrs: { title: `Edited ${dateTime.format(new Date(comment.editedAt))}` },
        })
      : null;
    const isMine = comment.userId === user?.id;
    return ui.el(
      'div',
      { className: 'flex items-center gap-2' },
      ui.avatar(comment.name),
      ui.el('span', { className: 'font-medium', text: comment.name }),
      ui.el('span', { className: 'flex gap-1 text-xs text-muted-foreground' }, time, edited),
      isMine
        ? ui.el(
            'span',
            { className: 'ml-auto flex gap-1' },
            iconButton({
              label: 'Edit comment',
              iconName: 'pencil',
              onClick: () => startEditing(comment),
            }),
            iconButton({
              label: 'Delete comment',
              iconName: 'trash-2',
              onClick: () => remove(comment),
            }),
          )
        : null,
    );
  }

  function commentItem(comment) {
    return ui.el(
      'li',
      { className: 'px-4 py-3', attrs: { 'data-comment-id': String(comment.id) } },
      header(comment),
      ui.el('p', {
        className: 'mt-1.5 whitespace-pre-line break-words pl-8',
        text: comment.content,
      }), // text, never innerHTML
    );
  }

  function showThread() {
    thread.removeAttribute('aria-busy');
    if (comments.length === 0) {
      ui.empty(thread, {
        icon: 'message-square',
        title: 'No comments yet',
        body: 'Ask a question or share an update; the whole project can read it.',
      });
      return;
    }
    // Declarative: one item per comment, oldest first as the server sends them
    thread.replaceChildren(ui.el('ul', { className: 'divide-y' }, ...comments.map(commentItem)));
  }

  function replaceComment(updated) {
    comments = comments.map((comment) => (comment.id === updated.id ? updated : comment));
    showThread();
  }

  function startEditing(comment) {
    const item = thread.querySelector(`[data-comment-id="${comment.id}"]`);
    const editor = ui.el('textarea', {
      className: 'textarea',
      attrs: { rows: '3', maxlength: '2000', 'aria-label': 'Comment text' },
    });
    editor.value = comment.content;
    const error = ui.el('p', {
      className: 'text-sm text-destructive empty:hidden',
      attrs: { role: 'alert' },
    });
    const save = ui.el('button', {
      className: 'btn',
      text: 'Save',
      attrs: { type: 'submit', 'data-size': 'sm' },
    });
    const cancel = ui.el('button', {
      className: 'btn',
      text: 'Cancel',
      attrs: { type: 'button', 'data-variant': 'outline', 'data-size': 'sm' },
    });
    const editForm = ui.el(
      'form',
      { className: 'mt-2 grid gap-2 pl-8' },
      editor,
      error,
      ui.el('div', { className: 'flex justify-end gap-2' }, cancel, save),
    );

    async function saveEdit(event) {
      event.preventDefault();
      error.textContent = '';
      save.disabled = true;
      try {
        replaceComment(await api.patch(`/comments/${comment.id}`, { content: editor.value }));
      } catch (requestError) {
        error.textContent = requestError.message; // e.g. "Comment cannot be empty"
        save.disabled = false;
      }
    }

    editForm.addEventListener('submit', saveEdit);
    editor.addEventListener('keydown', (event) => {
      if (isSendKey(event)) editForm.requestSubmit();
      if (event.key === 'Escape') showThread();
    });
    cancel.addEventListener('click', showThread);
    item.replaceChildren(header(comment), editForm);
    editor.focus();
  }

  async function remove(comment) {
    const preview =
      comment.content.length > PREVIEW_LENGTH
        ? `${comment.content.slice(0, PREVIEW_LENGTH)}…`
        : comment.content;
    const isConfirmed = await ui.confirm({
      title: 'Delete this comment?',
      body: `“${preview}” will be removed for everyone.`,
      confirmLabel: 'Delete comment',
      destructive: true,
    });
    if (!isConfirmed) return;
    try {
      await api.delete(`/comments/${comment.id}`);
      comments = comments.filter((other) => other.id !== comment.id);
      showThread();
      ui.toast({ category: 'success', title: 'Comment deleted' });
    } catch (requestError) {
      ui.toast({
        category: 'error',
        title: 'Could not delete the comment',
        description: requestError.message,
      });
    }
  }

  async function load() {
    section.replaceChildren(heading, thread, form);
    ui.skeletonRows(thread, SKELETON_ROWS); // 1. loading
    try {
      if (!taskId) throw new Error('Task ID is missing');
      user = await layout.userReady;
      comments = await api.get(commentUrl);
      showThread(); // 2. empty or 3. the thread
    } catch (requestError) {
      ui.errorState(thread, requestError, load); // 4. error: the server's message + "Try again"
    }
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    formError.textContent = '';
    send.disabled = true;
    try {
      comments = [...comments, await api.post(commentUrl, { content: content.value })];
      content.value = '';
      showThread();
    } catch (requestError) {
      formError.textContent = requestError.message;
    } finally {
      send.disabled = false;
    }
  });
  content.addEventListener('keydown', (event) => {
    if (isSendKey(event)) form.requestSubmit();
  });

  load();
})();
