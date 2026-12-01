import os from "os";
import path from "path";
import fs from "fs";

/**
 * Gets the current time as an ISO 8601 timestamp.
 * @returns {string} The current timestamp.
 */
export function getCurrentTimestamp() {
  return new Date().toISOString();
}

/**
 * Resolves a filename inside the operating system's temporary directory.
 * @param {string} fileName - Name of the file in the temporary directory.
 * @returns {string} The absolute path to the file.
 */
export function getTempLocalPath(fileName) {
  return path.join(os.tmpdir(), fileName);
}

/**
 * Encodes numeric values as a little-endian vector buffer, prefixed with the
 * number of dimensions as an unsigned 32-bit integer.
 * @param {number[]} data - The vector values to encode.
 * @returns {Buffer} The encoded vector buffer.
 */
export function array2VectorBuffer(data) {
  const sizeFloat = 4;
  const sizeDimensions = 4;
  const bufferSize = data.length * sizeFloat + sizeDimensions;

  const buffer = Buffer.allocUnsafe(bufferSize);
  // write size into buffer
  buffer.writeUInt32LE(data.length, 0);
  data.forEach((value, index) => {
    buffer.writeFloatLE(value, index * sizeFloat + sizeDimensions);
  });
  return buffer;
}

/**
 * Converts an OData date-time string to its date portion.
 * Values without a time portion are returned unchanged; nullish values are
 * returned unchanged as well.
 * @param {string | null | undefined} date - The OData date or date-time value.
 * @returns {string | null | undefined} The date portion or the original nullish/date value.
 */
export function getDateFromOdataFormat(date) {
  if (!date) return date;

  if (typeof date === "string") {
    if (date.includes("T")) {
      return date.split("T")[0];
    }
    return date;
  }
}

export function deleteFile(filePath) {
  fs.unlink(filePath, (error) => {
    if (error) {
      throw new Error(`Failed to delete file: ${error.message}`);
    }
  });
}

export function writeFileSync(filePath, data) {
  fs.writeFileSync(filePath, data, (error) => {
    if (error) {
      throw new Error(`Failed to write file: ${error.message}`);
    }
  });
}
