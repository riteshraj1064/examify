/**
 * @desc Standardize API Responses
 */
export const successResponse = (res, message, data = {}, meta = {}) => {
    return res.status(200).json({
        success: true,
        message,
        data,
        meta
    });
};

export const errorResponse = (res, statusCode, message, error = {}) => {
    return res.status(statusCode).json({
        success: false,
        message,
        error
    });
};
