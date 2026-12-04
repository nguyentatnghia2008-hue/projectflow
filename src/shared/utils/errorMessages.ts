import { isAppDataError, toAppDataError, type AppDataErrorCode } from '../../data';

const ERROR_CODE_MESSAGES: Record<AppDataErrorCode, string> = {
  PERMISSION_DENIED:
    'Bạn không có quyền thực hiện thao tác này hoặc tài khoản chưa xác thực email.',
  NOT_FOUND: 'Không tìm thấy dữ liệu hoặc tài nguyên yêu cầu.',
  FAILED_PRECONDITION:
    'Thao tác không đáp ứng điều kiện tiên quyết của hệ thống.',
  ALREADY_EXISTS: 'Dữ liệu này đã tồn tại trong hệ thống.',
  UNAVAILABLE:
    'Máy chủ tạm thời không phản hồi. Vui lòng kiểm tra kết nối mạng và thử lại.',
  CONFLICT_REV:
    'Dữ liệu vừa được cập nhật bởi một phiên làm việc khác. Vui lòng tải lại và thử lại.',
  AUTH_ERROR: 'Xác thực tài khoản không thành công. Vui lòng kiểm tra lại thông tin.',
  VALIDATION_ERROR: 'Dữ liệu nhập vào chưa hợp lệ. Vui lòng kiểm tra lại các trường thông tin.',
  UNAUTHENTICATED: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại để tiếp tục.',
  FIREBASE_NOT_CONFIGURED:
    'Chưa cấu hình kết nối Firebase (thiếu biến môi trường VITE_FIREBASE_*).',
  UNKNOWN: 'Đã xảy ra lỗi không xác định. Vui lòng thử lại sau.',
};

const AUTH_ORIGINAL_CODE_MESSAGES: Record<string, string> = {
  'auth/invalid-credential': 'Email hoặc mật khẩu không chính xác.',
  'auth/user-not-found': 'Không tìm thấy tài khoản với địa chỉ email này.',
  'auth/wrong-password': 'Mật khẩu không chính xác.',
  'auth/email-already-in-use': 'Địa chỉ email này đã được đăng ký cho một tài khoản khác.',
  'auth/weak-password': 'Mật khẩu quá yếu. Vui lòng sử dụng ít nhất 6 ký tự.',
  'auth/invalid-email': 'Định dạng địa chỉ email không hợp lệ.',
  'auth/popup-closed-by-user': 'Cửa sổ đăng nhập Google đã bị đóng trước khi hoàn tất.',
  'auth/too-many-requests':
    'Quá nhiều yêu cầu đăng nhập liên tiếp. Vui lòng đợi ít phút rồi thử lại.',
  'auth/network-request-failed':
    'Lỗi kết nối mạng khi xác thực. Vui lòng kiểm tra đường truyền.',
};

export function formatAppError(
  error: unknown,
  fallbackMessage = 'Đã xảy ra lỗi khi xử lý yêu cầu.'
): string {
  const normalized = isAppDataError(error)
    ? error
    : toAppDataError(error, fallbackMessage);

  if (
    normalized.originalCode &&
    normalized.originalCode in AUTH_ORIGINAL_CODE_MESSAGES
  ) {
    return AUTH_ORIGINAL_CODE_MESSAGES[normalized.originalCode] ?? ERROR_CODE_MESSAGES.AUTH_ERROR;
  }

  if (normalized.code === 'VALIDATION_ERROR' && normalized.message.trim().length > 0) {
    return `Dữ liệu không hợp lệ: ${normalized.message}`;
  }

  return ERROR_CODE_MESSAGES[normalized.code] ?? fallbackMessage;
}
