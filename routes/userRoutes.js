const express = require('express');
const {
    getAllUsers,
    getUserById,
    registerUser,
    loginUser,
    confirmLogin,
    updateUser,
    deleteUser,
    resetPassword,
} = require('../controllers/userController');
const { protect, validateTokenVersion } = require('../middleware/authMiddleware');

const router = express.Router();

router.post('/register', registerUser);
router.post('/login', loginUser);
router.post('/confirm-login', confirmLogin);
router.post('/reset-password', protect, resetPassword); 

router.get('/',protect, validateTokenVersion, getAllUsers);
router.get('/:id', protect, validateTokenVersion, getUserById);
router.put('/:id', protect, validateTokenVersion, updateUser);
router.delete('/:id', protect, validateTokenVersion, deleteUser);

module.exports = router;
