'use client';

import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/lib/supabaseClient';

const toKST_YYYY_MM_DD = (date) => {
    const offset = date.getTimezoneOffset();
    const adjustedDate = new Date(date.getTime() - (offset * 60000));
    return adjustedDate.toISOString().split('T')[0];
};

export default function CumulativeReportPage() {
  const [selectedDate, setSelectedDate] = useState(toKST_YYYY_MM_DD(new Date()));
  const [reportData, setReportData] = useState({ processedData: [], cumulativeTotalAmount: 0 });
  const [loading, setLoading] = useState(false);

  const fetchCumulativeRecords = useCallback(async (date) => {
    setLoading(true);
    const selectedMonthFirstDay = toKST_YYYY_MM_DD(new Date(new Date(date).getFullYear(), new Date(date).getMonth(), 1));
    const dayBeforeSelectedDate = toKST_YYYY_MM_DD(new Date(new Date(date).setDate(new Date(date).getDate() - 1)));

    console.log('Fetching records for date range:', selectedMonthFirstDay, 'to', dayBeforeSelectedDate);

    const { data, error } = await supabase.from('records')
      .select('*')
      .gte('날짜', selectedMonthFirstDay)
      .lte('날짜', dayBeforeSelectedDate)
      .order('날짜', { ascending: true });

    if (error) {
      console.error('Error fetching cumulative records:', error);
      alert('누적 데이터를 불러오는 중 오류가 발생했습니다.');
      setReportData({ processedData: [], cumulativeTotalAmount: 0 });
    } else {
      console.log('Raw data from Supabase:', data);

      // 1. Filter data based on the new rules
      let filteredData = data.filter(row =>
        row['하차지'] !== '에스씨공영' &&
        (Number(row['금액']) !== Number(row['횟수']))
      );

      // 2. Map data to normalize mmm for downstream calculations
      const processedData = filteredData.map(row => ({
        ...row,
        'mmm': Number(row['mmm']) || 1, // Normalize mmm for 단가 calculation
        '상차지': row['상차지'] ? row['상차지'].replace('에스씨', '') : row['상차지']
      }));

      // 3. Calculate grand total from the processed data (using original 금액)
      const grandCumulativeTotalAmount = processedData.reduce((sum, row) => {
          return sum + (Number(row['금액']) || 0);
      }, 0);

      console.log('Processed data (after filtering and mapping):', processedData);
      console.log('Grand Cumulative Total Amount:', grandCumulativeTotalAmount);

      setReportData({ processedData, cumulativeTotalAmount: grandCumulativeTotalAmount });
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchCumulativeRecords(selectedDate);
  }, [selectedDate, fetchCumulativeRecords]);

  const aggregateData = (data) => {
    const aggregated = {};
    const clientCumulativeTotals = {};

    data.forEach(row => {
        const client = row['하차지'];
        const item = row['상차지'];
        const key = `${client}-${item}`;

        if (!aggregated[key]) {
            aggregated[key] = {
                '거래처명': client,
                '품목': item,
                '수량': 0,
                '횟수': 0,
                '단가': 0,
                '공급가액': 0,
                '부가세': 0,
                '합계': 0,
            };
        }

        const mmValue = Number(row['mmm']); // Already normalized
        const trips = Number(row['횟수']) || 0;
        const amount = Number(row['금액']) || 0;

        aggregated[key]['수량'] += mmValue;
        aggregated[key]['횟수'] += trips;
        aggregated[key]['공급가액'] += amount;

        if (!clientCumulativeTotals[client]) {
            clientCumulativeTotals[client] = 0;
        }
        clientCumulativeTotals[client] += amount;
    });

    const result = Object.values(aggregated).map(group => {
        group['부가세'] = Math.round(group['공급가액'] * 0.1);
        group['합계'] = group['공급가액'] + group['부가세'];
        // Calculate 단가 as 공급가액 / 수량
        group['단가'] = group['수량'] > 0 ? Math.round(group['공급가액'] / group['수량']) : 0;
        return group;
    });

    result.sort((a, b) => {
        if (a['거래처명'] < b['거래처명']) return -1;
        if (a['거래처명'] > b['거래처명']) return 1;
        if (a['품목'] < b['품목']) return -1;
        if (a['품목'] > b['품목']) return 1;
        return 0;
    });

    const finalAggregatedData = result.map(group => ({
        ...group,
        clientCumulativeTotal: clientCumulativeTotals[group['거래처명']] || 0
    }));

    return finalAggregatedData;
  };

  const renderReportTable = (data, cumulativeTotalAmount) => {
    let currentClient = null;
    let clientSubtotal = { 공급가액: 0, 부가세: 0, 합계: 0 };
    let grandTotal = { 공급가액: 0, 부가세: 0, 합계: 0 };

    return (
        <div className="overflow-x-auto shadow-md rounded-lg">
            <div className="mb-4 p-4 bg-blue-50 rounded-lg">
                <h3 className="text-lg font-semibold text-blue-800">전체 전일누계금액: {cumulativeTotalAmount.toLocaleString()}</h3>
            </div>
            <table className="min-w-full bg-white">
                <thead className="bg-gray-800 text-white">
                    <tr>
                        <th className="py-3 px-4 text-sm font-semibold text-left">거래처명</th>
                        <th className="py-3 px-4 text-sm font-semibold text-left">품목</th>
                        <th className="py-3 px-4 text-sm font-semibold text-left">수량</th>
                        <th className="py-3 px-4 text-sm font-semibold text-left">단가</th>
                        <th className="py-3 px-4 text-sm font-semibold text-left">공급가액</th>
                        <th className="py-3 px-4 text-sm font-semibold text-left">부가세</th>
                        <th className="py-3 px-4 text-sm text-left">합계</th>
                    </tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                    {data.map((row, index) => {
                        const isNewClient = currentClient !== row['거래처명'];
                        if (isNewClient && currentClient !== null) {
                            const subtotalRow = (
                                <tr key={`subtotal-${currentClient}`} className="bg-gray-100 font-semibold">
                                    <td colSpan="4" className="py-3 px-4 text-sm text-right">소계</td>
                                    <td className="py-3 px-4 text-sm text-left">{clientSubtotal.공급가액.toLocaleString()}</td>
                                    <td className="py-3 px-4 text-sm text-left">{clientSubtotal.부가세.toLocaleString()}</td>
                                    <td className="py-3 px-4 text-sm text-left">{clientSubtotal.합계.toLocaleString()}</td>
                                </tr>
                            );
                            const clientCumulativeTotalRow = (
                                <tr key={`client-cumulative-${currentClient}`} className="bg-gray-50 font-semibold text-blue-700">
                                    <td colSpan="4" className="py-3 px-4 text-sm text-right">전일누계금액 ({currentClient})</td>
                                    <td colSpan="3" className="py-3 px-4 text-sm text-left">{row.clientCumulativeTotal.toLocaleString()}</td>
                                </tr>
                            );
                            clientSubtotal = { 공급가액: 0, 부가세: 0, 합계: 0 };
                            currentClient = row['거래처명'];
                            clientSubtotal.공급가액 += row['공급가액'];
                            clientSubtotal.부가세 += row['부가세'];
                            clientSubtotal.합계 += row['합계'];
                            grandTotal.공급가액 += row['공급가액'];
                            grandTotal.부가세 += row['부가세'];
                            grandTotal.합계 += row['합계'];
                            return (
                                <>
                                    {subtotalRow}
                                    {clientCumulativeTotalRow}
                                    <tr key={index} className="hover:bg-gray-50">
                                        <td className="py-3 px-4 text-sm text-gray-700 text-left">{row['거래처명']}</td>
                                        <td className="py-3 px-4 text-sm text-gray-700 text-left">{row['품목']}</td>
                                        <td className="py-3 px-4 text-sm text-gray-700 text-left">{row['수량'].toLocaleString()}</td>
                                        <td className="py-3 px-4 text-sm text-gray-700 text-left">{row['단가'].toLocaleString()}</td>
                                        <td className="py-3 px-4 text-sm text-gray-700 text-left">{row['공급가액'].toLocaleString()}</td>
                                        <td className="py-3 px-4 text-sm text-gray-700 text-left">{row['부가세'].toLocaleString()}</td>
                                        <td className="py-3 px-4 text-sm text-gray-700 text-left">{row['합계'].toLocaleString()}</td>
                                    </tr>
                                </>
                            );
                        } else {
                            currentClient = row['거래처명'];
                            clientSubtotal.공급가액 += row['공급가액'];
                            clientSubtotal.부가세 += row['부가세'];
                            clientSubtotal.합계 += row['합계'];
                            grandTotal.공급가액 += row['공급가액'];
                            grandTotal.부가세 += row['부가세'];
                            grandTotal.합계 += row['합계'];
                            return (
                                <tr key={index} className="hover:bg-gray-50">
                                    <td className="py-3 px-4 text-sm text-gray-700 text-left">{row['거래처명']}</td>
                                    <td className="py-3 px-4 text-sm text-gray-700 text-left">{row['품목']}</td>
                                    <td className="py-3 px-4 text-sm text-gray-700 text-left">{row['수량'].toLocaleString()}</td>
                                    <td className="py-3 px-4 text-sm text-gray-700 text-left">{row['단가'].toLocaleString()}</td>
                                    <td className="py-3 px-4 text-sm text-gray-700 text-left">{row['공급가액'].toLocaleString()}</td>
                                    <td className="py-3 px-4 text-sm text-gray-700 text-left">{row['부가세'].toLocaleString()}</td>
                                    <td className="py-3 px-4 text-sm text-gray-700 text-left">{row['합계'].toLocaleString()}</td>
                                </tr>
                            );
                        }
                    })}
                    {currentClient !== null && (
                        <tr key={`subtotal-last`} className="bg-gray-100 font-semibold">
                            <td colSpan="4" className="py-3 px-4 text-sm text-right">소계</td>
                            <td className="py-3 px-4 text-sm text-left">{clientSubtotal.공급가액.toLocaleString()}</td>
                            <td className="py-3 px-4 text-sm text-left">{clientSubtotal.부가세.toLocaleString()}</td>
                            <td className="py-3 px-4 text-sm text-left">{clientSubtotal.합계.toLocaleString()}</td>
                        </tr>
                    )}
                    <tr className="bg-gray-200 font-bold">
                        <td colSpan="4" className="py-3 px-4 text-sm text-right">총 합계</td>
                        <td className="py-3 px-4 text-sm text-left">{grandTotal.공급가액.toLocaleString()}</td>
                        <td className="py-3 px-4 text-sm text-left">{grandTotal.부가세.toLocaleString()}</td>
                        <td className="py-3 px-4 text-sm text-left">{grandTotal.합계.toLocaleString()}</td>
                    </tr>
                </tbody>
            </table>
        </div>
    );
  };

  return (
    <div className="container mx-auto p-4">
      <h1 className="text-2xl font-bold mb-4">일별 누적 판매 보고서</h1>
      <div className="mb-4">
        <label htmlFor="date-select" className="block text-sm font-medium text-gray-700">날짜 선택:</label>
        <input 
          type="date" 
          id="date-select" 
          value={selectedDate} 
          onChange={(e) => setSelectedDate(e.target.value)}
          className="mt-1 p-2 border rounded-md shadow-sm"
        />
      </div>

      {loading ? (
        <div className="text-center py-10"><p>데이터를 불러오는 중입니다...</p></div>
      ) : reportData.processedData && reportData.processedData.length > 0 ? (
        (() => {
            const aggregatedData = aggregateData(reportData.processedData);
            return renderReportTable(aggregatedData, reportData.cumulativeTotalAmount);
        })()
      ) : (
        <div className="text-center py-10 px-4 bg-gray-50 rounded-lg">
            <p className="text-gray-500">선택된 날짜 범위에 데이터가 없습니다.</p>
        </div>
      )}
    </div>
  );
}