const multer = require('multer');
const path = require('path');
const fs = require('fs');
const AppError = require('../errors/AppError');

const baseFolder = 'uploads';
if (!fs.existsSync(baseFolder)) {
    fs.mkdirSync(baseFolder, { recursive: true });
}

const allowedExtensions = [
    '.jpg',
    '.jpeg',
    '.png',
    '.pdf',
    '.doc',
    '.docx',
    '.xls',
    '.xlsx',
    '.ppt',
    '.pptx',
    '.txt',
    ".mp3",
    ".wav",
    ".aac",
    ".m4a",
    ".ogg",
    ".webm"
];

const ticketAttachmentExtensions = [
    '.jpg',
    '.jpeg',
    '.png',
    '.pdf',
    '.doc',
    '.docx',
    '.xls',
    '.xlsx',
];

const createStorage = (subFolder) => multer.diskStorage({
    destination(req, file, cb) {
        const folder = path.join(baseFolder, subFolder);
        if (!fs.existsSync(folder)) fs.mkdirSync(folder, { recursive: true });
        cb(null, folder);
    },
    filename(req, file, cb) {
        const ext = path.extname(file.originalname);
        const baseName = path.basename(file.originalname, ext);
        const now = new Date();
        const timestamp = now.toISOString().replace(/[-T:.Z]/g, '');
        const cleanTimestamp = `${timestamp.slice(0, 8)}_${timestamp.slice(8, 17)}`;
        const uniqueSuffix = Math.random().toString(36).slice(2, 8);
        cb(null, `${baseName}_${cleanTimestamp}_${uniqueSuffix}${ext}`);
    }
});

const uploadExcel = multer({
    storage: createStorage('excel'),
    limits: { fileSize: 50 * 1024 * 1024 },
    fileFilter(req, file, cb) {
        const ext = path.extname(file.originalname).toLowerCase();
        if (ext !== '.xlsx' && ext !== '.xls') {
            return cb(AppError.badRequest('Only Excel files (.xlsx, .xls) are allowed'), false);
        }
        cb(null, true);
    }
});

const uploadImage = multer({
    storage: createStorage('images'),
    limits: { fileSize: 20 * 1024 * 1024 },
    fileFilter(req, file, cb) {
        const ext = path.extname(file.originalname).toLowerCase();
        if (!allowedExtensions.includes(ext)) {
            return cb(AppError.badRequest('File type not allowed'), false);
        }
        cb(null, true);
    }
});

const uploadDocument = multer({
    storage: createStorage('documents'),
    limits: { fileSize: 20 * 1024 * 1024 },
    fileFilter(req, file, cb) {
        const ext = path.extname(file.originalname).toLowerCase();
        if (!allowedExtensions.includes(ext)) {
            return cb(AppError.badRequest('Only document files (.pdf, .doc, .docx) are allowed'), false);
        }
        cb(null, true);
    }
});

const uploadTicketAttachment = multer({
    storage: createStorage('ticket'),
    limits: { fileSize: 20 * 1024 * 1024 },
    fileFilter(req, file, cb) {
        const ext = path.extname(file.originalname).toLowerCase();
        if (!ticketAttachmentExtensions.includes(ext)) {
            return cb(AppError.badRequest('Only image, PDF, Word, and Excel files are allowed'), false);
        }
        cb(null, true);
    }
});

module.exports = {
    uploadExcel,
    uploadImage,
    uploadDocument,
    uploadTicketAttachment
};
