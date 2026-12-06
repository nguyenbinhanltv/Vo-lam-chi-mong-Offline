// Names the panel shows for game data and admin actions.
import { h } from './dom.js';

// Worn positions 1–14 as named by the repository's own gear data; 21–24 from the client slot table.
export const SLOT_NAMES = { 1: 'Vũ khí', 2: 'Kỳ binh', 3: 'Áo', 4: 'Hộ thủ', 5: 'Đai lưng', 6: 'Giày', 7: 'Mũ', 8: 'Dây chuyền', 9: 'Nhẫn', 10: 'Vòng tay', 11: 'Ngọc bội', 12: 'Phi phong', 13: 'Bảo phù', 14: 'Thần khí', 21: 'Yên', 22: 'Dây cương', 23: 'Bàn đạp', 24: 'Móng sắt' };
// The skill window's own tabs: 1 = phái, 2 = Giang Hồ, the rest grouped as "khác", 5 = phu thê.
// Tab 9 is the Đan Điền book set: all eight are needLevel 65 and their desc opens with
// "[Đan Điền cấp N có thể học thông qua mật tịch]".
export const TAB_NAMES = { 1: 'Phái', 2: 'Giang Hồ', 3: 'Cơ bản', 4: 'Bang hội', 5: 'Phu thê', 9: 'Đan Điền', 13: 'Bang hội', 14: 'Dịch Cân Kinh' };
export const QUALITY = ['Thường', 'Tốt', 'Hiếm', 'Thần'];
export const TITLE_KIND = { ranked: 'Xếp hạng', earned: 'Tự đạt', granted: 'Quản trị' };
export const slotName = pos => SLOT_NAMES[pos] || (pos >= 21 ? `Ô thú ${pos}` : `Ô ${pos}`);
export const partyName = p => p ? `Phái ${p}` : 'Chung';
export const tabName = tab => TAB_NAMES[tab] || `Nhóm ${tab}`;
export const isCharGear = d => d.kind === 2 && d.position >= 1 && d.position < 21;
export const isMountGear = d => d.kind === 2 && d.position >= 21 && d.position <= 31;

// Item icon as the client draws it (/cdn/res/data/ico_jpg/icon_<icon>.jpg), name in its quality colour.
export const itemIcon = d => d && d.iconUrl ? h('img', { src: d.iconUrl, alt: '', width: 24, height: 24, style: 'vertical-align:middle;margin-right:6px' }) : null;
export const itemName = d => h('span', { text: d.name, style: d.color ? `color:${d.color}` : null });

export const ACTION_LABELS = {
  basic: 'Chỉ số & tiền', points: 'Điểm tiềm năng', 'points-reset': 'Trả điểm tiềm năng', appearance: 'Ngoại hình', teleport: 'Dịch chuyển',
  kick: 'Đưa ra khỏi game', password: 'Đặt mật khẩu', 'account-lock': 'Khóa/mở tài khoản', 'role-create': 'Tạo nhân vật', delete: 'Xóa nhân vật',
  'item-add': 'Thêm vật phẩm', 'item-remove': 'Xóa vật phẩm', 'gear-set': 'Bộ trang bị', 'material-pack': 'Gói nguyên liệu', 'equip-forge': 'Rèn trang bị',
  skills: 'Kỹ năng', meridian: 'Kinh mạch', training: 'Rèn luyện', kungfu: 'Công pháp', task: 'Nhiệm vụ', guild: 'Bang hội', title: 'Danh hiệu',
  achievement: 'Thành tựu', buffs: 'Buff', seals: 'Ấn Lăng Ba', 'mall-reset': 'Kỳ Trân Các', vip: 'Gói VIP', welfare: 'Phúc lợi',
  'mount-add': 'Thêm thú cưỡi', 'mount-remove': 'Xóa thú cưỡi', 'mount-max': 'Nuôi thú tối đa', 'mount-slots': 'Ô chuồng thú', 'mount-state': 'Trạng thái thú',
  'mount-gear-add': 'Gắn trang bị thú', 'mount-gear-remove': 'Tháo trang bị thú', undo: 'Hoàn tác', 'test-preset': 'Gói test tính năng',
};
export const FIELD_LABELS = { name: 'tên', level: 'cấp', exp: 'EXP', free: 'điểm tiềm năng', copper: 'đồng', gold: 'TPoint', locked: 'TPoint khóa', zhenqi: 'chân khí',
  scene: 'bản đồ', pages: 'trang túi', bag: 'món trong túi', worn: 'món đang mặc', mounts: 'thú cưỡi', skills: 'kỹ năng' };
export const actionName = a => ACTION_LABELS[a] || a;
