using OrderService as srv from '../../../../srv/order-service';

annotate srv.Orders with {
    Region @(
        Common.ValueListWithFixedValues: true,
        Common.ValueList               : {
            $Type         : 'Common.ValueListType',
            CollectionPath: 'RegionVH',
            Parameters    : [{
                $Type            : 'Common.ValueListParameterInOut',
                LocalDataProperty: Region,
                ValueListProperty: 'ID'
            }]
        }
    );
}
