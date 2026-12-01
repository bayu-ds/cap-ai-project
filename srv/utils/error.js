import getLocalizeText from "./i18n.js";

/**
 * @typedef {"NOT_FOUND" | "FORBIDDEN" | "BAD_REQUEST" | "EXTERNAL_SERVICE_ERROR"} CapErrorType
 */

/** @type {{NOT_FOUND: CapErrorType, FORBIDDEN: CapErrorType, BAD_REQUEST: CapErrorType, EXTERNAL_SERVICE_ERROR: CapErrorType}} */
const ErrorType = {
  NOT_FOUND: "NOT_FOUND",
  FORBIDDEN: "FORBIDDEN",
  BAD_REQUEST: "BAD_REQUEST",
  EXTERNAL_SERVICE_ERROR: "EXTERNAL_SERVICE_ERROR"
};

/**
 * Base class for service errors that can be converted to CAP error responses.
 * This class is abstract and must be extended.
 */
class CapServiceError {
  /**
   * @param {CapErrorType} type - The error type code.
   * @param {number} status - The HTTP status code
   * @param {string} message - The functional error message
   */
  constructor(type, status, message) {
    // JavaScript abstract class enforcement check
    if (this.constructor === CapServiceError) {
      throw new TypeError(
        getLocalizeText("error.common.invalidClassConstruct", ["CapServiceError"])
      );
    }

    this.type = type;
    this.status = status;
    this.message = message;
  }

  /**
   * Converts this error to a CAP OData error response payload.
   * @returns {{status: number, message: string, code: CapErrorType}} Standard CAP error object.
   */
  toCapError() {
    return {
      status: this.status,
      message: this.message,
      code: this.type
    };
  }
}

/** An error indicating that the requested resource could not be found. */
export class NotFound extends CapServiceError {
  /** Creates a not-found error with a localized default message. */
  constructor() {
    super(ErrorType.NOT_FOUND, 404, getLocalizeText("error.common.notFound", [], "Not Found"));
  }
}

/** An error indicating that the request is forbidden. */
export class ForbiddenRequest extends CapServiceError {
  /** Creates a forbidden error with a localized default message. */
  constructor() {
    super(ErrorType.FORBIDDEN, 403, getLocalizeText("error.common.forbidden", [], "Forbidden"));
  }
}

/** An authorization error with a caller-provided message. */
export class NotAuthorizedRequest extends CapServiceError {
  /**
   * @param {string} message - The authorization error message.
   */
  constructor(message) {
    super(ErrorType.FORBIDDEN, 403, message);
  }
}

/** An error indicating that the request is invalid. */
export class BadRequestError extends CapServiceError {
  /**
   * @param {string} message - The validation or request error message.
   */
  constructor(message) {
    super(ErrorType.BAD_REQUEST, 400, message);
  }
}

/** An error indicating that an external service failed. */
export class ExternalServiceError extends CapServiceError {
  /**
   * @param {string} message - The external service error message.
   */
  constructor(message) {
    super(ErrorType.EXTERNAL_SERVICE_ERROR, 500, message);
  }
}
