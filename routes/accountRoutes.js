const express = require('express');
const {
    getAllAccounts,
    getAccountById,
    createAccount,
    updateAccount,
    deleteAccount,
    depositToAccount,
    withdrawFromAccount,
} = require('../controllers/accountController');
const { protect } = require('../middleware/authMiddleware');

const router = express.Router();

// Account Routes
router.get('/', protect, getAllAccounts);
router.get('/:id', protect, getAccountById);
router.post('/', protect, createAccount);
router.put('/:id', protect, updateAccount);
router.delete('/:id', protect, deleteAccount);

// Deposit and Withdraw Routes
router.post('/:id/deposit', protect, depositToAccount);
router.post('/:id/withdraw', protect, withdrawFromAccount);

module.exports = router;
