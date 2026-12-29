import type { Customer } from '../types';
import { Button, Table } from 'react-bootstrap';

interface CustomerTableProps {
    customers: Customer[];
    canManage: boolean;
    onEdit: (customer: Customer) => void;
    onDelete: (id: string) => void;
    onView: (customer: Customer) => void;
}

export default function CustomerTable({ customers, canManage, onEdit, onDelete, onView }: CustomerTableProps) {
    return (
        <div className="erp-table-wrap">
            <Table hover responsive className="erp-records">
                <thead>
                    <tr>
                        <th>公司名称</th>
                        <th>公司简称</th>
                        <th>联系人名称</th>
                        <th>部门</th>
                        <th>职位</th>
                        <th>操作</th>
                    </tr>
                </thead>
                <tbody>
                    {customers.map((customer) => (
                        <tr key={customer._id}>
                            <td data-label="公司名称">{customer.companyName}</td>
                            <td data-label="公司简称">{customer.CompanyNickname}</td>
                            <td data-label="联系人">{customer.name}</td>
                            <td data-label="部门">{customer.department}</td>
                            <td data-label="职位">{customer.position}</td>
                            <td data-label="操作">
                                <Button
                                    variant="outline-primary"
                                    size="sm"
                                    className="me-2"
                                    onClick={() => onView(customer)}
                                >
                                    联系人详情
                                </Button>
                                {canManage && (
                                    <>
                                        <Button
                                            variant="warning"
                                            size="sm"
                                            className="me-2"
                                            onClick={() => onEdit(customer)}
                                        >
                                            编辑
                                        </Button>
                                        <Button
                                            variant="danger"
                                            size="sm"
                                            onClick={() => onDelete(customer._id)}
                                        >
                                            删除
                                        </Button>
                                    </>
                                )}
                            </td>
                        </tr>
                    ))}
                    {customers.length === 0 && <tr><td colSpan={6} className="text-center text-muted">没有符合条件的客户</td></tr>}
                </tbody>
            </Table>
        </div>
    );
}


