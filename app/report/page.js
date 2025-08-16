'use client';

import { useState, useEffect, useCallback } from 'react';
import * as XLSX from 'xlsx';
import { supabase } from '@/lib/supabaseClient';

const toKST_YYYY_MM_DD = (date) => {
    const offset = date.getTimezoneOffset();
    const adjustedDate = new Date(date.getTime() - (offset * 60000));
    return adjustedDate.toISOString().split('T')[0];
};

const initialNewItem = {
    '날짜': toKST_YYYY_MM_DD(new Date()),
    '차량번호': '',
    '상차지': '',
    '하차지': '',
    'mmm': '',
    '횟수': 1,
    '단가': 0,
    '비고': ''
};

export default function ReportPage() {
  const [originalData, setOriginalData] = useState([]);
  const [filteredData, setFilteredData] = useState([]);
  const [newItem, setNewItem] = useState(initialNewItem);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState('aggregated'); // 'aggregated' or 'raw'
  const [searchStartDate, setSearchStartDate] = useState('');
  const [searchEndDate, setSearchEndDate] = useState('');
  const [searchClient, setSearchClient] = useState('');
  const [searchItem, setSearchItem] = useState('');
  const [searchVehicleNumber, setSearchVehicleNumber] = useState('');
  const [editingRowId, setEditingRowId] = useState(null);
  const [editingRowData, setEditingRowData] = useState(null);

  const fetchRecords = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase.from('records').select('*').order('날짜', { ascending: true });
    if (error) {
      console.error('Error fetching records:', error);
      alert('데이터를 불러오는 중 오류가 발생했습니다.');
    } else {
      setOriginalData(data);
      setFilteredData(data);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    const today = new Date();
    const firstDayOfLastMonth = new Date(today.getFullYear(), today.getMonth() - 1, 1);
    const lastDayOfLastMonth = new Date(today.getFullYear(), today.getMonth(), 0);

    setSearchStartDate(toKST_YYYY_MM_DD(firstDayOfLastMonth));
    setSearchEndDate(toKST_YYYY_MM_DD(lastDayOfLastMonth));
    
    fetchRecords();
  }, [fetchRecords]);

  useEffect(() => {
    // Trigger search when originalData is loaded and default dates are set
    if (originalData.length > 0 && searchStartDate && searchEndDate) {
        handleSearch();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [originalData, searchStartDate, searchEndDate]);


  const handleSearch = () => {
    let data = originalData;
    if (searchStartDate) {
        data = data.filter(row => row['날짜'] >= searchStartDate);
    }
    if (searchEndDate) {
        data = data.filter(row => row['날짜'] <= searchEndDate);
    }
    if (searchClient) {
        data = data.filter(row => row['하차지'] && row['하차지'].includes(searchClient));
    }
    if (searchItem) {
        data = data.filter(row => row['상차지'] && row['상차지'].includes(searchItem));
    }
    if (searchVehicleNumber) {
        data = data.filter(row => row['차량번호'] && String(row['차량번호']).includes(searchVehicleNumber));
    }
    setFilteredData(data);
  };

  const resetSearch = () => {
    setSearchStartDate('');
    setSearchEndDate('');
    setSearchClient('');
    setSearchItem('');
    setSearchVehicleNumber('');
    setFilteredData(originalData);
  }

  const handleFileUpload = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const bstr = event.target.result;
        const wb = XLSX.read(bstr, { type: 'binary', cellDates: true });
        const wsname = wb.SheetNames[0];
        const ws = wb.Sheets[wsname];
        const rawData = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "" });

        const dataRows = rawData.filter(row => {
            if (!row || row.length === 0) return false;
            const date = row[0];
            if (!date) return false;
            const parsedDate = new Date(date);
            return !isNaN(parsedDate.getTime());
        });

        if (dataRows.length === 0) {
            alert("엑셀 파일에서 유효한 데이터 행을 찾지 못했습니다. 첫 번째 열에 날짜 데이터가 있는지 확인해주세요.");
            return;
        }

        const jsonData = dataRows.map(row => ({
            '날짜': row[0],
            '차량번호': row[1],
            '상차지': row[2],
            '하차지': row[3],
            'mmm': row[4],
            '횟수': row[5],
            '단가': row[6],
            '금액': row[7],
            '비고': row[8]
        }));

        const cleanedData = jsonData.filter(row => {
            if (!row['상차지'] && !row['하차지'] && !row['금액'] && !row['횟수']) {
                return false;
            }
            return true;
        });

        if (cleanedData.length === 0) {
            alert("엑셀 파일에서 유효한 데이터 행을 찾지 못했습니다.");
            return;
        }

        const recordsToUpload = cleanedData.map(row => {
            const newRow = { ...row };
            if (newRow['날짜'] instanceof Date) {
                newRow['날짜'] = toKST_YYYY_MM_DD(newRow['날짜']);
            }
            return newRow;
        });

        alert(`${recordsToUpload.length}개의 유효한 데이터를 데이터베이스에 저장합니다.`);
        const { error } = await supabase.from('records').insert(recordsToUpload);
        if (error) throw error;

        alert(`성공적으로 저장되었습니다.`);
        fetchRecords();

      } catch (error) {
        console.error("Error processing or uploading Excel file:", error);
        alert(`엑셀 파일을 처리하거나 저장하는 중 오류가 발생했습니다: ${error.message}`);
      }
    };
    reader.readAsBinaryString(file);
  };

  const downloadExcel = () => {
    const dataToExport = filteredData.map(item => ({
      '날짜': new Date(item.날짜).toLocaleDateString('ko-KR'),
      '차량번호': item.차량번호,
      '상차지': item.상차지,
      '하차지': item.하차지,
      'mmm': item.mmm,
      '횟수': item.횟수,
      '단가': item.단가,
      '금액': item.금액,
      '비고': item.비고,
    }));

    const worksheet = XLSX.utils.json_to_sheet(dataToExport);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "데이터");
    XLSX.writeFile(workbook, `데이터.xlsx`);
  };

  const handleNewItemChange = (e) => {
    const { name, value } = e.target;
    const updatedItem = { ...newItem, [name]: value };

    // Recalculate 금액 if 횟수 or 단가 changes
    if (name === '횟수' || name === '단가') {
        const 횟수 = Number(name === '횟수' ? value : updatedItem.횟수);
        const 단가 = Number(name === '단가' ? value : updatedItem.단가);
        updatedItem.금액 = 횟수 * 단가;
    }
    setNewItem(updatedItem);
  };

  const handleAddItem = async (e) => {
    e.preventDefault();
    if (!newItem['날짜'] || !newItem['하차지'] || !newItem['상차지']) {
        alert('날짜, 상차지, 하차지는 필수 입력 항목입니다.');
        return;
    }
    
    const itemToInsert = { ...newItem };
    // Ensure date is in KST
    itemToInsert['날짜'] = toKST_YYYY_MM_DD(new Date(itemToInsert['날짜']));

    const { error } = await supabase.from('records').insert([itemToInsert]);

    if (error) {
        console.error('Error adding item:', error);
        alert('데이터 추가 중 오류가 발생했습니다.');
    } else {
        setOriginalData(prev => [...prev, itemToInsert].sort((a, b) => new Date(a.날짜) - new Date(b.날짜)));
        setFilteredData(prev => [...prev, itemToInsert].sort((a, b) => new Date(a.날짜) - new Date(b.날짜)));
        setNewItem(initialNewItem);
    }
  };

  const handleDelete = async (recordId) => {
    if (confirm("정말로 이 데이터를 삭제하시겠습니까?")) {
        const { error } = await supabase.from('records').delete().match({ id: recordId });
        if (error) {
            alert('데이터 삭제 중 오류가 발생했습니다.');
            console.error('Error deleting record:', error);
        } else {
            setOriginalData(prev => prev.filter(row => row.id !== recordId));
            setFilteredData(prev => prev.filter(row => row.id !== recordId));
            alert('데이터가 성공적으로 삭제되었습니다.');
        }
    }
  };

  const handleEditClick = (record) => {
    setEditingRowId(record.id);
    setEditingRowData(record);
  };

  const handleCancelClick = () => {
    setEditingRowId(null);
    setEditingRowData(null);
  };

  const handleSaveClick = async (recordId) => {
    const { id, ...dataToUpdate } = editingRowData;
    const { error } = await supabase.from('records').update(dataToUpdate).match({ id: recordId });

    if (error) {
        alert('데이터 업데이트 중 오류가 발생했습니다.');
        console.error('Error updating record:', error);
    } else {
        setOriginalData(prev => prev.map(row => row.id === recordId ? editingRowData : row));
        setFilteredData(prev => prev.map(row => row.id === recordId ? editingRowData : row));
        setEditingRowId(null);
        setEditingRowData(null);
        alert('데이터가 성공적으로 수정되었습니다.');
    }
  };

  const handleEditingRowChange = (e, field) => {
    setEditingRowData(prev => ({ ...prev, [field]: e.target.value }));
  };

  const tableHeaders = ['날짜', '차량번호', '상차지', '하차지', 'mmm', '횟수', '단가', '금액', '비고', '동작'];

  const renderTable = (data) => (
    <div className="overflow-x-auto shadow-md rounded-lg">
        <table className="min-w-full bg-white">
            <thead className="bg-gray-800 text-white">
                <tr>
                    {tableHeaders.map(header => <th key={header} className="py-3 px-4 text-sm font-semibold text-left">{header}</th>)}
                </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
                {data.map((row) => (
                    <tr key={row.id} className="hover:bg-gray-50">
                        {tableHeaders.map(header => 
                            <td key={header} className="py-3 px-4 text-sm text-gray-700 text-left">
                                {editingRowId === row.id && header !== '동작' ? (
                                    <input 
                                        type={header === '날짜' ? 'date' : 'text'}
                                        value={editingRowData[header] || ''} 
                                        onChange={(e) => handleEditingRowChange(e, header)} 
                                        className="p-1 border rounded w-full"
                                    />
                                ) : (
                                    header === '날짜'
                                        ? new Date(row[header]).toLocaleDateString('ko-KR')
                                        : (header.includes('금액') || header.includes('단가')) 
                                            ? Number(row[header] || 0).toLocaleString() 
                                            : row[header]
                                )}
                            </td>
                        )}
                        <td className="py-3 px-4 text-sm text-gray-700 text-left">
                            {editingRowId === row.id ? (
                                <>
                                    <button onClick={() => handleSaveClick(row.id)} className="text-blue-600 hover:text-blue-900 mr-2">저장</button>
                                    <button onClick={handleCancelClick} className="text-gray-600 hover:text-gray-900">취소</button>
                                </>
                            ) : (
                                <>
                                    <button onClick={() => handleEditClick(row)} className="text-indigo-600 hover:text-indigo-900 mr-2">수정</button>
                                    <button onClick={() => handleDelete(row.id)} className="text-red-600 hover:text-red-900">삭제</button>
                                </>
                            )}
                        </td>
                    </tr>
                ))}
            </tbody>
        </table>
    </div>
  );

  

  return (
    <div className="container mx-auto p-4">
      <div className="mb-4 flex items-center gap-4 bg-gray-50 p-4 rounded-lg shadow-sm">
        <input 
          type="file" 
          accept=".xlsx, .xls, .csv"
          onChange={handleFileUpload}
          className="block w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100"
        />
        <button 
          onClick={downloadExcel}
          className="px-4 py-2 bg-green-600 text-white font-semibold rounded-full hover:bg-green-700 disabled:bg-gray-400 shadow-sm flex-shrink-0"
          disabled={filteredData.length === 0}
        >
          엑셀로 내보내기
        </button>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2 bg-gray-50 p-4 rounded-lg shadow-sm">
        <input type="date" value={searchStartDate} onChange={e => setSearchStartDate(e.target.value)} className="p-2 border rounded" />
        <span className="mx-2">~</span>
        <input type="date" value={searchEndDate} onChange={e => setSearchEndDate(e.target.value)} className="p-2 border rounded" />
        <input type="text" placeholder="업체명" value={searchClient} onChange={e => setSearchClient(e.target.value)} className="p-2 border rounded" />
        <input type="text" placeholder="품목" value={searchItem} onChange={e => setSearchItem(e.target.value)} className="p-2 border rounded" />
        <input type="text" placeholder="차량번호" value={searchVehicleNumber} onChange={e => setSearchVehicleNumber(e.target.value)} className="p-2 border rounded" />
        <button onClick={handleSearch} className="px-4 py-2 bg-blue-600 text-white font-semibold rounded-full hover:bg-blue-700 shadow-sm">검색</button>
        <button onClick={resetSearch} className="px-4 py-2 bg-gray-600 text-white font-semibold rounded-full hover:bg-gray-700 shadow-sm">초기화</button>
      </div>

      {/* 개별 입력 폼 */}
      <form onSubmit={handleAddItem} className="mb-6 p-4 bg-white rounded-lg shadow-md">
        <h2 className="text-lg font-semibold mb-3">개별 데이터 추가</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-4">
            <div>
                <label htmlFor="newItemDate" className="block text-sm font-medium text-gray-700">날짜</label>
                <input id="newItemDate" type="date" name="날짜" value={newItem.날짜} onChange={handleNewItemChange} className="mt-1 p-2 block w-full border rounded-md shadow-sm" required />
            </div>
            <div>
                <label htmlFor="newItemVehicleNumber" className="block text-sm font-medium text-gray-700">차량번호</label>
                <input id="newItemVehicleNumber" placeholder="차량번호" name="차량번호" value={newItem.차량번호} onChange={handleNewItemChange} className="mt-1 p-2 block w-full border rounded-md shadow-sm" />
            </div>
            <div>
                <label htmlFor="newItemLoadingPlace" className="block text-sm font-medium text-gray-700">상차지</label>
                <input id="newItemLoadingPlace" placeholder="상차지 (예: 에스씨모래)" name="상차지" value={newItem.상차지} onChange={handleNewItemChange} className="mt-1 p-2 block w-full border rounded-md shadow-sm" required />
            </div>
            <div>
                <label htmlFor="newItemUnloadingPlace" className="block text-sm font-medium text-gray-700">하차지</label>
                <input id="newItemUnloadingPlace" placeholder="하차지 (업체명)" name="하차지" value={newItem.하차지} onChange={handleNewItemChange} className="mt-1 p-2 block w-full border rounded-md shadow-sm" required />
            </div>
            <div>
                <label htmlFor="newItemMmm" className="block text-sm font-medium text-gray-700">mmm</label>
                <input id="newItemMmm" placeholder="mmm" name="mmm" value={newItem.mmm} onChange={handleNewItemChange} className="mt-1 p-2 block w-full border rounded-md shadow-sm" />
            </div>
            <div>
                <label htmlFor="newItemTrips" className="block text-sm font-medium text-gray-700">횟수</label>
                <input id="newItemTrips" type="text" placeholder="횟수" name="횟수" value={newItem.횟수} onChange={handleNewItemChange} className="mt-1 p-2 block w-full border rounded-md shadow-sm" />
            </div>
            <div>
                <label htmlFor="newItemUnitPrice" className="block text-sm font-medium text-gray-700">단가</label>
                <input id="newItemUnitPrice" type="text" placeholder="단가" name="단가" value={newItem.단가} onChange={handleNewItemChange} className="mt-1 p-2 block w-full border rounded-md shadow-sm" />
            </div>
            <div>
                <label htmlFor="newItemRemarks" className="block text-sm font-medium text-gray-700">비고</label>
                <input id="newItemRemarks" placeholder="비고" name="비고" value={newItem.비고} onChange={handleNewItemChange} className="mt-1 p-2 block w-full border rounded-md shadow-sm" />
            </div>
            <div className="col-span-full md:col-span-1 flex items-end">
                <button type="submit" className="p-2 bg-blue-500 text-white rounded-md hover:bg-blue-600 w-full">항목 추가</button>
            </div>
        </div>
      </form>

      <div className="mb-4 border-b border-gray-200">
        <nav className="-mb-px flex gap-6" aria-label="Tabs">
          <button onClick={() => setView('aggregated')} className={`${view === 'aggregated' ? 'border-blue-500 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'} whitespace-nowrap py-4 px-1 border-b-2 font-medium text-sm`}>일별 집계 보고서</button>
          <button onClick={() => setView('raw')} className={`${view === 'raw' ? 'border-blue-500 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'} whitespace-nowrap py-4 px-1 border-b-2 font-medium text-sm`}>전체 데이터</button>
        </nav>
      </div>

      {loading ? (
        <div className="text-center py-10"><p>데이터를 불러오는 중입니다...</p></div>
      ) : filteredData.length > 0 ? (
        renderTable(filteredData)
      ) : (
        <div className="text-center py-10 px-4 bg-gray-50 rounded-lg">
            <p className="text-gray-500">표시할 데이터가 없습니다.</p>
        </div>
      )}
    </div>
  );
}
