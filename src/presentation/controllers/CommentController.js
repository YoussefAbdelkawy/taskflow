const CREATED = 201;
const NO_CONTENT = 204;

/** HTTP in, JSON out for task comments (FR4) and editing or deleting your own (FR10). */
class CommentController {
  constructor({ commentService }) {
    this.commentService = commentService;
  }

  add = (req, res) => {
    const comment = this.commentService.addComment({
      taskId: Number(req.params.id),
      content: req.body?.content,
      user: req.user,
    });
    res.status(CREATED).json(comment);
  };

  list = (req, res) => {
    res.json(this.commentService.listComments(Number(req.params.id), req.user));
  };

  // FR10 US10-3
  edit = (req, res) => {
    const comment = this.commentService.edit({
      commentId: Number(req.params.id),
      content: req.body?.content,
      user: req.user,
    });
    res.json(comment);
  };

  // FR10 US10-3
  remove = (req, res) => {
    this.commentService.delete({ commentId: Number(req.params.id), user: req.user });
    res.status(NO_CONTENT).end();
  };
}

module.exports = CommentController;
