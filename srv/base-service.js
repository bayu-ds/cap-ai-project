import cds from "@sap/cds";
import getLocalizeText from "./utils/i18n.js";
import { extractPropertyFromCqn, removeCqnByPropertyName } from "./utils/cqn.js";

const UserRoles = {
  Admin: "Admin",
  FileAdmin: "FileAdmin"
};

/**
 * Base class for CAP services with shared request, localization, and CQN helpers.
 * @extends cds.ApplicationService
 */
export default class BaseService extends cds.ApplicationService {
  async init() {
    this.before("*", (req) => {
      const ctx = cds.context;
      const roles = this.getUserRoles(req);
      ctx.auth = {
        roles: roles,
        userId: this.getUserId(req),
        isAdmin: roles.includes(UserRoles.Admin),
        isFileAdmin: roles.includes(UserRoles.FileAdmin)
      };
    });

    return super.init();
  }

  /**
   * Gets the ID of the user associated with a request.
   *
   * @param {object} req - CAP request.
   * @returns {string} User ID, or `"privileged"` when the request has no user ID.
   */
  getUserId(req) {
    return req?.user?.id || "privileged";
  }

  getUserRoles(req) {
    const outRoles = new Set();
    const add = (role) => {
      if (typeof role === "string") outRoles.add(role);
    };

    const roles = req?.user?.roles;
    if (Array.isArray(roles)) {
      for (const role of roles) add(role);
    } else if (roles && typeof roles === "object") {
      for (const [key, value] of Object.entries(roles)) {
        if (value) add(key);
      }
    }

    const amsRoles = req?.user?.amsRoles;
    if (Array.isArray(amsRoles)) {
      for (const role of amsRoles) add(role);
    }
    return Array.from(outRoles);
  }

  /**
   * Returns localized text for a translation key.
   *
   * @param {string} i18TextId - Translation key.
   * @param {Array<*>} [values=[]] - Values used to interpolate the translated text.
   * @param {string} [defaultText=""] - Text to use when the key is not available.
   * @returns {string} Localized text.
   */
  getText(i18TextId, values = [], defaultText = "") {
    return getLocalizeText(i18TextId, values, defaultText);
  }

  /**
   * Checks whether a CAP request selects a single entity.
   *
   * @param {object} req - CAP request.
   * @returns {boolean} Whether the SELECT query is marked as a single-entity request.
   */
  isSingleEntityRequest(req) {
    return req.query?.SELECT?.one ?? false;
  }

  /**
   * Checks whether a SELECT query expands the named entity.
   *
   * Supports the columns-based CQN structure and alternate `expand` structures.
   *
   * @param {object} req - CAP request.
   * @param {string} entityName - Name of the entity to check for an expand.
   * @returns {boolean|undefined} Whether the entity is expanded; undefined when the
   * query has no expand structure to inspect.
   */
  isExpandEntity(req, entityName) {
    const select = req.query?.SELECT;

    if (!select) {
      return false;
    }

    // 1. Check inside columns array (Standard CAP V4 / CQN structure)
    if (Array.isArray(select.columns)) {
      const expanded = select.columns.some(
        (col) => Array.isArray(col?.ref) && col.ref[0] === entityName && Array.isArray(col?.expand)
      );
      return expanded;
    }

    // 2. Fallback check for distinct expand arrays/objects (Common in OData V2 or certain CAP releases)
    if (select.expand) {
      if (Array.isArray(select.expand)) {
        const expanded = select.expand.some((exp) =>
          Array.isArray(exp.ref) ? exp.ref[0] === entityName : exp.ref === entityName
        );
        return expanded;
      }
      if (typeof select.expand === "object") {
        const expanded = select.expand[entityName] !== undefined;
        return expanded;
      }
    }
  }

  /**
   * Rejects a CAP request with one or more errors converted to CAP error payloads.
   *
   * @param {object} req - CAP request to reject.
   * @param {object|Array<object>} err - Error or errors exposing `toCapError()`.
   * @returns {void}
   */
  rejectWithError(req, err) {
    const asCapError = (instance) => instance.toCapError();

    if (Array.isArray(err)) {
      const details = err.map(asCapError);
      const payload = {
        code: "MULTIPLE_ERRORS",
        message: this.getText("error.common.multipleError", [], "Multiple Error"),
        details: details
      };

      req.reject(payload);
    }

    const payload = asCapError(err);
    req.reject(payload);
  }

  /**
   * Recursively crawls a CQN 'where' clause array to extract filter
   * values/conditions matching a specific property name.
   *
   * @param {Array} whereClause - The req.query.SELECT.where array
   * @param {String} propertyName - The column/property to extract (e.g., 'amount', 'status', 'productName')
   * @returns {Array<Object>} List of matched condition objects containing the operator and value
   */
  extractPropertyFromCqn(whereClause, propertyName) {
    return extractPropertyFromCqn(whereClause, propertyName);
  }

  /**
   * Recursively removes conditions matching a specific property name from a CQN 'where' array.
   * Automatically cleans up dangling or orphaned 'and'/'or' logical connectors.
   *
   * @param {Array} whereClause - The original CQN where array
   * @param {String} propertyName - The field name to strip out (e.g., 'status', 'amount')
   * @returns {Array} A new, cleaned CQN where array
   */
  removeCqnByPropertyName(whereClause, propertyName) {
    return removeCqnByPropertyName(whereClause, propertyName);
  }
}
