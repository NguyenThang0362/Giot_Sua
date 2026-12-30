import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'Đã xảy ra lỗi không mong muốn.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('App ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      let friendlyMsg = 'Không thể tải dữ liệu. Vui lòng thử tải lại trang.';
      if (this.state.message.includes('Quota exceeded')) {
        friendlyMsg =
          'Hệ thống tạm chạm giới hạn truy vấn miễn phí trong ngày. Hạn mức sẽ tự làm mới vào ngày mai.';
      } else if (this.state.message.includes('permission')) {
        friendlyMsg =
          'Không có quyền truy cập dữ liệu gia đình này. Vui lòng kiểm tra lại Mã Gia Đình.';
      }

      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-[var(--background)] text-[var(--foreground)]">
          <div className="w-full max-w-md rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-4">
            <h1 className="text-xl font-bold">Có sự cố nhỏ</h1>
            <p className="text-sm text-[var(--muted)] leading-relaxed">{friendlyMsg}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full min-h-[48px] rounded-2xl bg-[var(--primary)] text-[#FFF9F2] font-semibold text-sm hover:opacity-95 active:scale-[0.99] transition"
            >
              Tải lại ứng dụng
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
