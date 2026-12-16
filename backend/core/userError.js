// An error the user can fix (bad input, rejected spreadsheet). The API answers
// with its message and status; any other error is ours, gets logged and the
// client sees a generic message. The message is an English template, translated
// on the way out with its params: "no period starts on {date}".
class UserError extends Error {
  constructor(message, { status = 400, kind = "input", details = null, params } = {}) {
    super(message);
    this.status = status;
    this.kind = kind;
    this.details = details;
    this.params = params;
  }
}

module.exports = UserError;
