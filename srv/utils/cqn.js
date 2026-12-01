/**
 * Recursively crawls a CQN 'where' clause array to extract filter
 * values/conditions matching a specific property name.
 *
 * @param {Array} whereClause - The req.query.SELECT.where array
 * @param {String} propertyName - The column/property to extract (e.g., 'amount', 'status', 'productName')
 * @returns {Array<Object>} List of matched condition objects containing the operator and value
 */
export function extractPropertyFromCqn(whereClause, propertyName) {
  if (!whereClause || !Array.isArray(whereClause)) return [];

  let results = [];

  for (let i = 0; i < whereClause.length; i++) {
    const token = whereClause[i];
    if (!token) continue;

    // --- 1. Handle Nested Expressions/Arrays or Functions ---
    if (Array.isArray(token)) {
      results.push(...extractPropertyFromCqn(token, propertyName));
      continue;
    }

    // --- 2. Handle Explicit Parenthetical Expressions ({xpr: [...]}) ---
    if (token.xpr && Array.isArray(token.xpr)) {
      results.push(...extractPropertyFromCqn(token.xpr, propertyName));
      continue;
    }

    // --- 3. Handle OData/CQN Function Calls ({func: '...', args: [...]}) ---
    if (token.func && Array.isArray(token.args)) {
      // Check if the target property is referenced within the function arguments
      const hasPropertyRef = token.args.some((arg) => arg.ref && arg.ref.includes(propertyName));
      if (hasPropertyRef) {
        // Extract the literal value argument from the function parameters
        const valToken = token.args.find((arg) => arg.val !== undefined);
        results.push({
          operator: token.func, // e.g., 'startswith'
          value: valToken ? valToken.val : null
        });
      }
      continue;
    }

    // --- 4. Handle Standard Operations (e.g., {ref: ['status']}, '=', {val: '2'}) ---
    if (token.ref && token.ref.includes(propertyName)) {
      const operator = whereClause[i + 1];
      const nextToken = whereClause[i + 2];

      // Verify if the next elements match a standard comparison sequence
      if (typeof operator === "string" && nextToken && nextToken.val !== undefined) {
        results.push({
          operator: operator, // e.g., '=', '>=', '<='
          value: nextToken.val
        });
      }
    }
  }

  return results;
}

/**
 * Recursively removes conditions matching a specific property name from a CQN 'where' array.
 * Automatically cleans up dangling or orphaned 'and'/'or' logical connectors.
 *
 * @param {Array} whereClause - The original CQN where array
 * @param {String} propertyName - The field name to strip out (e.g., 'status', 'amount')
 * @returns {Array} A new, cleaned CQN where array
 */
export function removeCqnByPropertyName(whereClause, propertyName) {
  if (!whereClause || !Array.isArray(whereClause)) return [];

  const cleanLogicalOperators = (arr) => {
    let result = [];

    for (let i = 0; i < arr.length; i++) {
      const current = arr[i];
      const next = arr[i + 1];

      // Skip consecutive logical operators (e.g., ['and', 'and'] -> keeps only one)
      if ((current === "and" || current === "or") && (next === "and" || next === "or")) {
        continue;
      }
      result.push(current);
    }

    // Trim trailing operators off the back end
    if (result[result.length - 1] === "and" || result[result.length - 1] === "or") {
      result.pop();
    }

    // Trim leading operators off the front end
    if (result[0] === "and" || result[0] === "or") {
      result.shift();
    }

    return result;
  };

  let processed = [];

  for (let i = 0; i < whereClause.length; i++) {
    const token = whereClause[i];
    if (token === undefined || token === null) continue;

    // --- 1. Handle Nested Plain Arrays ---
    if (Array.isArray(token)) {
      const cleanedNested = removeCqnByPropertyName(token, propertyName);
      if (cleanedNested.length > 0) {
        processed.push(cleanedNested);
      }
      continue;
    }

    // --- 2. Handle Expressions Wrapped inside Objects ({xpr: [...]}) ---
    if (token.xpr && Array.isArray(token.xpr)) {
      const cleanedXpr = removeCqnByPropertyName(token.xpr, propertyName);
      if (cleanedXpr.length > 0) {
        processed.push({ xpr: cleanedXpr });
      }
      continue;
    }

    // --- 3. Handle OData Function Trees ({func: '...', args: [...]}) ---
    if (token.func && Array.isArray(token.args)) {
      const containsTargetRef = token.args.some((arg) => arg.ref && arg.ref.includes(propertyName));
      if (!containsTargetRef) {
        processed.push(token);
      }
      continue;
    }

    // --- 4. Handle Flat Comparison Sequences (e.g., {ref:['status']}, '=', {val:'2'}) ---
    if (token.ref && token.ref.includes(propertyName)) {
      // A standard CQN token group here occupies 3 positions: [Ref, Operator, Val]
      // We safely skip over the operator and value tokens by incrementing the index loop
      i += 2;
      continue;
    }

    // --- 5. Temporarily Retain Structural Logical Operators ---
    // Logical operators ('and', 'or') are collected and scrubbed in the next step
    processed.push(token);
  }

  // --- 6. Post-Scrubbing: Cleanup Orphaned Logical Operators ---
  return cleanLogicalOperators(processed);
}
